/**
 * live-set.mjs — commands for reading and modifying the Live Set
 *
 *   connect
 *   list-tracks
 *   read-track <N> [--include <sections...>]
 *   set-tempo <bpm>
 *   set-key <root> <scale>
 *   rename <track|scene> <index> <name>
 */

import { callTool, parseResult, extractField } from "../utils.mjs";
import { fmtConnect, fmtListTracks, fmtReadTrack } from "../formatters.mjs";

export async function cmdConnect() {
  const raw = await callTool("ppal-connect");
  const data = parseResult(raw);
  console.log(data ? fmtConnect(data) : raw);
}

export async function cmdListTracks() {
  const raw = await callTool("ppal-read-live-set", { include: ["tracks"] });
  const data = parseResult(raw);
  console.log(data ? fmtListTracks(data) : raw);
}

/**
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdReadTrack(positional, flags) {
  const arg = positional[0];
  if (!arg) throw new Error("Usage: read-track <trackIndex|rtN> [--include <sections...>]");

  const include = flags["--include"] ? [flags["--include"]].flat() : ["session-clips"];

  // Support return tracks: rt0, rt1, A, B
  const lower = arg.toLowerCase();
  let args;
  if (lower.startsWith("rt")) {
    const idx = Number(lower.slice(2));
    if (isNaN(idx)) throw new Error(`Invalid return track: "${arg}". Use rt0, rt1, etc.`);
    args = { returnTrackIndex: idx, include };
  } else if (/^[a-z]$/.test(lower)) {
    const idx = lower.charCodeAt(0) - 97;
    args = { returnTrackIndex: idx, include };
  } else {
    const trackIndex = Number(arg);
    if (isNaN(trackIndex)) throw new Error(`Invalid track index: "${arg}"`);
    args = { trackIndex, include };
  }

  const raw = await callTool("ppal-read-track", args);
  const data = parseResult(raw);
  console.log(data ? fmtReadTrack(data) : raw);
}

/**
 * @param {string[]} positional
 */
export async function cmdSetTempo(positional) {
  const bpm = Number(positional[0]);
  if (isNaN(bpm) || bpm < 20 || bpm > 999) {
    throw new Error("Usage: set-tempo <bpm>  (20–999)");
  }
  await callTool("ppal-update-live-set", { tempo: bpm });
  console.log(`Tempo set to ${bpm} BPM`);
}

/**
 * @param {string[]} positional  words are joined: set-key C Major → "C Major"
 */
export async function cmdSetKey(positional) {
  if (positional.length === 0) {
    throw new Error('Usage: set-key <root> <scale>  e.g. set-key C Major · set-key "F#" Minor · set-key off');
  }
  const value = positional.join(" ");
  const scale = value.toLowerCase() === "off" ? "" : value;
  await callTool("ppal-update-live-set", { scale });
  console.log(scale ? `Key set to ${scale}` : "Scale disabled");
}

/**
 * @param {string[]} positional  [type, index, ...nameParts]
 */
export async function cmdRename(positional) {
  const [type, indexStr, ...nameParts] = positional;
  const index = Number(indexStr);
  const name = nameParts.join(" ");
  if (!type || isNaN(index) || !name) {
    throw new Error("Usage: rename <track|scene> <index> <name>");
  }

  if (type === "track") {
    const raw = await callTool("ppal-read-track", { trackIndex: index, include: [] });
    const data = parseResult(raw);
    const id = String(data?.id ?? extractField(raw, "id"));
    if (!id || id === "null") throw new Error(`Could not resolve ID for track ${index}.\n${raw}`);
    await callTool("ppal-update-track", { ids: id, name });
    console.log(`Track ${index} renamed to "${name}"`);
  } else if (type === "scene") {
    const raw = await callTool("ppal-read-scene", { sceneIndex: index, include: [] });
    const data = parseResult(raw);
    const id = String(data?.id ?? extractField(raw, "id"));
    if (!id || id === "null") throw new Error(`Could not resolve ID for scene ${index}.\n${raw}`);
    await callTool("ppal-update-scene", { ids: id, name });
    console.log(`Scene ${index} renamed to "${name}"`);
  } else {
    throw new Error(`Unknown type "${type}". Use: track or scene`);
  }
}
