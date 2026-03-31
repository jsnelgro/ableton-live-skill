/**
 * clips.mjs — clip and playback commands
 *
 *   play <scene N | arrangement | stop>
 *   create-clips <jsonArray>
 *   update-clip <slot> [--notes <midi>] [--mode replace|merge] [--name <n>] [--length <bar:beat>]
 *   capture-scene [--name <n>] [--at <sceneIndex>]
 */

import { callTool, parseResult, log } from "../utils.mjs";

/**
 * @param {string[]} positional  e.g. ["scene", "0"] | ["stop"] | ["arrangement"]
 */
export async function cmdPlay(positional) {
  const [action, arg] = positional;
  const actions = {
    scene: () => callTool("ppal-playback", { action: "play-scene", sceneIndex: Number(arg ?? 0) }),
    arrangement: () => callTool("ppal-playback", { action: "play-arrangement" }),
    stop: () => callTool("ppal-playback", { action: "stop" }),
  };
  if (!action || !actions[action]) {
    throw new Error("Usage: play <scene N | arrangement | stop>");
  }
  console.log(await actions[action]());
}

/**
 * @param {string[]} positional
 */
export async function cmdCreateClips(positional) {
  const jsonArgs = positional[0];
  if (!jsonArgs) {
    throw new Error('Usage: create-clips \'[{"slot":"0/0","length":"4:0","notes":"..."}]\'');
  }
  const clips = JSON.parse(jsonArgs);
  if (!Array.isArray(clips)) throw new Error("create-clips expects a JSON array");
  log(`Creating ${clips.length} clips in parallel...`);
  const results = await Promise.all(clips.map((clip) => callTool("ppal-create-clip", clip)));
  results.forEach((r, i) => console.log(`clip ${i}: ${r}`));
}

/**
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdUpdateClip(positional, flags) {
  const slot = positional[0];
  if (!slot) {
    throw new Error(
      "Usage: update-clip <slot> [--notes <midi>] [--mode replace|merge] [--name <name>] [--length <bar:beat>]"
    );
  }

  log(`Reading clip at slot ${slot}...`);
  const clipRaw = await callTool("ppal-read-clip", { slot, include: [] });
  const clipData = parseResult(clipRaw);
  const clipId = clipData?.id ?? clipRaw.match(/\bid[:\s]*["']?(\S+?)["']?[,\s}]/)?.[1];
  if (!clipId) throw new Error(`Could not resolve clip ID for slot ${slot}.\n${clipRaw}`);

  const args = {
    ids: String(clipId),
    noteUpdateMode: /** @type {string} */ (flags["--mode"] ?? "merge"),
  };
  if (flags["--notes"]) args.notes = /** @type {string} */ (flags["--notes"]);
  if (flags["--name"]) args.name = /** @type {string} */ (flags["--name"]);
  if (flags["--length"]) args.length = /** @type {string} */ (flags["--length"]);

  log(`Updating clip ${clipId}...`);
  console.log(await callTool("ppal-update-clip", args));
}

/**
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdCaptureScene(flags) {
  const args = { count: 1, capture: true };
  if (flags["--name"]) args.name = /** @type {string} */ (flags["--name"]);
  if (flags["--at"] != null) args.sceneIndex = Number(flags["--at"]);

  log("Capturing playing clips into new scene...");
  console.log(await callTool("ppal-create-scene", args));
}
