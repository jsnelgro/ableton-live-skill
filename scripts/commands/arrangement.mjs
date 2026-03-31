/**
 * arrangement.mjs — stamp-to-arrangement and read-arrangement commands
 *
 *   stamp-to-arrangement [--scenes 0,1,2,...] [--start 1|1] [--length 4:0]
 *     Stamp session scenes into the arrangement sequentially, auto-spacing by length.
 *     Defaults to all scenes with clips, starting at bar 1, 4 bars each.
 *
 *   read-arrangement [--track N]
 *     Overview of all arrangement clips across all tracks (or one track).
 */

import { callTool, parseResult, extractField, log } from "../utils.mjs";

// ─── stamp-to-arrangement ─────────────────────────────────────────────────────

/**
 * Stamp session scenes into the arrangement sequentially, auto-spacing by clip length.
 * Reads scene IDs in parallel, then fires all duplications in parallel.
 *
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdStampToArrangement(flags) {
  // 1. Resolve which scenes to stamp
  let sceneIndices;
  if (flags["--scenes"]) {
    sceneIndices = String(flags["--scenes"]).split(",").map(Number);
  } else {
    const raw = await callTool("ppal-read-live-set", { include: ["scenes"] });
    const data = parseResult(raw);
    if (!data?.scenes) throw new Error(`Could not read live set scenes.\n${raw}`);
    sceneIndices = data.scenes
      .filter((s) => s.clipCount > 0)
      .map((s) => s.sceneIndex)
      .sort((a, b) => a - b);
  }
  if (sceneIndices.length === 0) {
    throw new Error("No scenes with clips found. Use --scenes 0,1,2,... to specify manually.");
  }

  // 2. Parse start position and length
  const startStr = String(flags["--start"] ?? "1|1");
  const lengthStr = String(flags["--length"] ?? "4:0");
  const barsPerScene = Number(lengthStr.split(":")[0]);
  if (isNaN(barsPerScene) || barsPerScene <= 0) {
    throw new Error(`Invalid --length "${lengthStr}". Use bar:beat format, e.g. "4:0"`);
  }
  const [startBarStr, startBeatStr] = startStr.split("|");
  const startBar = Number(startBarStr);
  const startBeat = Number(startBeatStr ?? 1);

  // 3. Read all scene IDs in parallel
  log(`Reading ${sceneIndices.length} scene IDs...`);
  const scenes = await Promise.all(
    sceneIndices.map(async (sceneIndex) => {
      const raw = await callTool("ppal-read-scene", { sceneIndex, include: [] });
      const data = parseResult(raw);
      const id = String(data?.id ?? extractField(raw, "id"));
      if (!id || id === "null") throw new Error(`Could not resolve ID for scene ${sceneIndex}.\n${raw}`);
      return { sceneIndex, id };
    })
  );

  // 4. Calculate positions and duplicate all scenes in parallel
  log(`Stamping ${scenes.length} scene(s) to arrangement starting at ${startStr}, ${lengthStr} each...`);
  const results = await Promise.all(
    scenes.map(({ sceneIndex, id }, i) => {
      const arrangementStart = `${startBar + i * barsPerScene}|${startBeat}`;
      return callTool("ppal-duplicate", {
        id,
        type: "scene",
        count: 1,
        withoutClips: false,
        withoutDevices: false,
        arrangementStart,
        arrangementLength: lengthStr,
      }).then((result) => ({ sceneIndex, arrangementStart, result }));
    })
  );

  // 5. Print summary
  for (const { sceneIndex, arrangementStart, result } of results) {
    const data = parseResult(result);
    const clipCount = data?.clips?.length ?? "?";
    console.log(`scene ${sceneIndex} → ${arrangementStart} (${clipCount} clips)`);
  }
  const endBar = startBar + scenes.length * barsPerScene - 1;
  console.log(`\n${scenes.length} scene(s) stamped — bars ${startBar} to ${endBar}`);
}

// ─── read-arrangement ─────────────────────────────────────────────────────────

/**
 * Show an overview of all arrangement clips across all tracks.
 *
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdReadArrangement(flags) {
  const filterTrack = flags["--track"] != null ? Number(flags["--track"]) : null;

  const liveSetRaw = await callTool("ppal-read-live-set", { include: ["tracks"] });
  const liveSetData = parseResult(liveSetRaw);
  if (!liveSetData?.tracks) throw new Error(`Could not read live set.\n${liveSetRaw}`);

  const tracks = filterTrack !== null
    ? liveSetData.tracks.filter((t) => t.trackIndex === filterTrack)
    : liveSetData.tracks;

  // Read arrangement clips for all tracks in parallel
  const trackDetails = await Promise.all(
    tracks.map(async (t) => {
      const raw = await callTool("ppal-read-track", { trackIndex: t.trackIndex, include: ["arrangement-clips"] });
      const data = parseResult(raw);
      return { track: t, clips: data?.arrangementClips ?? [] };
    })
  );

  const lines = [`Arrangement · ${liveSetData.tempo} BPM · ${liveSetData.scale}`, ``];
  let totalClips = 0;
  for (const { track, clips } of trackDetails) {
    if (clips.length === 0) continue;
    lines.push(`  Track ${track.trackIndex} · ${track.name}`);
    for (const clip of clips) {
      const name = clip.name ? `  "${clip.name}"` : "";
      lines.push(`    ${clip.arrangementStart}${name}`);
    }
    totalClips += clips.length;
  }
  if (totalClips === 0) {
    lines.push(`  No arrangement clips found`);
  } else {
    lines.push(``, `${totalClips} clip(s) across ${trackDetails.filter((t) => t.clips.length > 0).length} track(s)`);
  }
  console.log(lines.join("\n"));
}
