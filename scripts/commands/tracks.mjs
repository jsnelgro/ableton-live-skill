/**
 * tracks.mjs — track creation and duplication commands
 *
 *   scaffold-track <name> <device> [--scene N] [--length bar:beat] [--notes <midi>]
 *   duplicate <track|scene|clip> <index|slot> [--name <n>] [--to-slot <slot>] [--without-clips]
 */

import { callTool, parseResult, extractField, parseTrackIndex, findTrackIndex, log } from "../utils.mjs";

/**
 * Composite: create MIDI track → confirm index → add instrument → create clip.
 * Prints `trackIndex: N` and `slot: N/S` so the caller can reference them immediately.
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdScaffoldTrack(positional, flags) {
  const [name, device] = positional;
  if (!name || !device) {
    throw new Error(
      "Usage: scaffold-track <name> <device> [--scene N] [--length bar:beat] [--notes <midi-string>]"
    );
  }
  const scene = Number(flags["--scene"] ?? 0);
  const length = /** @type {string} */ (flags["--length"] ?? "4:0");
  const notes = /** @type {string | undefined} */ (flags["--notes"]);

  log(`Creating track "${name}"...`);
  const createResult = await callTool("ppal-create-track", { type: "midi", name });
  let trackIndex = parseTrackIndex(createResult);

  if (trackIndex === null) {
    const liveSetResult = await callTool("ppal-read-live-set", { include: ["tracks"] });
    trackIndex = findTrackIndex(liveSetResult, name);
    if (trackIndex === null) {
      throw new Error(`Could not find track "${name}" after creation.\n\nLive set:\n${liveSetResult}`);
    }
  }
  log(`Track confirmed at index ${trackIndex}`);

  log(`Adding ${device}...`);
  await callTool("ppal-create-device", { deviceName: device, path: `t${trackIndex}` });

  const slot = `${trackIndex}/${scene}`;
  log(`Creating clip at slot ${slot}...`);
  await callTool("ppal-create-clip", { slot, length, ...(notes ? { notes } : {}) });

  console.log(`trackIndex: ${trackIndex}`);
  console.log(`slot: ${slot}`);
}

/**
 * Duplicate a track, scene, or clip.
 *   duplicate track <trackIndex> [--name <n>] [--without-clips]
 *   duplicate scene <sceneIndex> [--name <n>]
 *   duplicate clip  <slot>       [--to-slot <slot>] [--name <n>]
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdDuplicate(positional, flags) {
  const [type, ref] = positional;
  if (!type || !ref) {
    throw new Error(
      "Usage: duplicate <track|scene|clip> <trackIndex|sceneIndex|slot> [--name <n>] [--to-slot <slot>] [--without-clips]"
    );
  }

  let id;

  if (type === "track") {
    const trackIndex = Number(ref);
    if (isNaN(trackIndex)) throw new Error("track index must be a number");
    log(`Reading track ${trackIndex}...`);
    const raw = await callTool("ppal-read-track", { trackIndex, include: [] });
    const data = parseResult(raw);
    id = String(data?.id ?? extractField(raw, "id"));
    if (!id || id === "null") throw new Error(`Could not resolve ID for track ${trackIndex}.\n${raw}`);
  } else if (type === "scene") {
    const sceneIndex = Number(ref);
    if (isNaN(sceneIndex)) throw new Error("scene index must be a number");
    log(`Reading scene ${sceneIndex}...`);
    const raw = await callTool("ppal-read-scene", { sceneIndex, include: [] });
    const data = parseResult(raw);
    id = String(data?.id ?? extractField(raw, "id"));
    if (!id || id === "null") throw new Error(`Could not resolve ID for scene ${sceneIndex}.\n${raw}`);
  } else if (type === "clip") {
    log(`Reading clip at slot ${ref}...`);
    const raw = await callTool("ppal-read-clip", { slot: ref, include: [] });
    const data = parseResult(raw);
    id = String(data?.id ?? extractField(raw, "id"));
    if (!id || id === "null") throw new Error(`Could not resolve clip ID for slot ${ref}.\n${raw}`);
  } else {
    throw new Error(`Unknown type "${type}". Use: track, scene, or clip`);
  }

  const dupeArgs = {
    id,
    type,
    count: 1,
    withoutClips: "--without-clips" in flags,
    withoutDevices: false,
  };
  if (flags["--name"]) dupeArgs.name = /** @type {string} */ (flags["--name"]);
  if (flags["--to-slot"]) dupeArgs.toSlot = /** @type {string} */ (flags["--to-slot"]);

  log(`Duplicating ${type} ${id}...`);
  const result = await callTool("ppal-duplicate", dupeArgs);
  console.log(result);
}
