/**
 * drums.mjs — scaffold-drums and build-loop commands
 *
 *   scaffold-drums <kitDevice> [--scene N] [--template 4floor|breakbeat] [--name <trackName>]
 *     Create a MIDI drum track, add a kit device, read the drum map for real pad pitches,
 *     and populate a clip with a named template pattern.
 *
 *   build-loop <jsonArray of {name, device, notes, scene?, length?}>
 *     Parallel multi-track scaffold: scaffold all tracks concurrently in one command.
 */

import { callTool, parseResult, parseTrackIndex, findTrackIndex, log } from "../utils.mjs";

// ─── Drum pattern templates ───────────────────────────────────────────────────

const TEMPLATES = ["4floor", "breakbeat"];

/**
 * Build a MIDI note string for a named drum template.
 * Uses actual pitches from the drum map; falls back to GM defaults when a pad isn't found.
 *
 * @param {"4floor" | "breakbeat"} template
 * @param {{ kick: string|null, snare: string|null, closedHat: string|null, openHat: string|null }} pitches
 * @returns {string}
 */
function buildDrumPattern(template, { kick, snare, closedHat, openHat }) {
  const k  = kick      ?? "C1";
  const s  = snare     ?? "D1";
  const ch = closedHat ?? "F#1";
  const oh = openHat   ?? closedHat ?? "Bb1";

  if (template === "4floor") {
    // Kick on all 4 beats, snare backbeat 2+4, 8th-note hats, open hat on "and" of 4
    return [
      `v110 t/4 ${k} 1|1`,
      `v95 ${k} 1|2,3,4`,
      `v100 ${s} 1|2,4`,
      `v80 ${ch} 1|1,1.5,2,2.5,3,3.5,4`,
      `v70 ${oh} 1|4.5`,
      `@2-4=1`,
    ].join("\n");
  }

  if (template === "breakbeat") {
    // Syncopated kick, snare 2+4 with ghost on 2.5, open hats, variation on bar 2
    return [
      `v110 t/4 ${k} 1|1`,
      `v95 ${k} 1|2.75,3`,
      `v85 ${k} 2|1,3.5`,
      `v100 ${s} 1|2,4`,
      `v90 ${s} 2|2.5`,
      `v80 ${ch} 1|1,1.5,2,2.5,3,3.5`,
      `v70 ${oh} 1|4,4.5`,
      `@3-4=1`,
      `@4=2`,
    ].join("\n");
  }

  throw new Error(`Unknown template: ${template}`);
}

/**
 * Resolve standard drum pad pitches from a drum map object.
 * Returns null for each pad that can't be identified by name.
 *
 * @param {Record<string, string>} drumMap  pitch → pad name
 * @returns {{ kick: string|null, snare: string|null, closedHat: string|null, openHat: string|null }}
 */
function resolveDrumPitches(drumMap) {
  // Build reverse map: lowercase pad name → pitch
  /** @type {Record<string, string>} */
  const byName = {};
  for (const [pitch, name] of Object.entries(drumMap)) {
    byName[String(name).toLowerCase()] = pitch;
  }

  /** @param {string[]} patterns */
  const find = (patterns) => {
    for (const pat of patterns) {
      for (const [name, pitch] of Object.entries(byName)) {
        if (name.includes(pat)) return pitch;
      }
    }
    return null;
  };

  return {
    kick:      find(["kick", "bass drum", "bd "]),
    snare:     find(["snare", "snr", "sd "]),
    closedHat: find(["closed", "chh", "closed hat", "hi-hat", "hihat"]),
    openHat:   find(["open hat", "ohh", "open hi"]),
  };
}

// ─── scaffold-drums ───────────────────────────────────────────────────────────

/**
 * Composite: create MIDI track → add drum kit → read drum map → create clip with template pattern.
 *
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdScaffoldDrums(positional, flags) {
  const [kitDevice] = positional;
  if (!kitDevice) {
    throw new Error(
      "Usage: scaffold-drums <kitDevice> [--scene N] [--template 4floor|breakbeat] [--name <trackName>]"
    );
  }

  const scene     = Number(flags["--scene"] ?? 0);
  const template  = /** @type {string} */ (flags["--template"] ?? "4floor");
  const trackName = /** @type {string} */ (flags["--name"] ?? "Drums");

  if (!TEMPLATES.includes(template)) {
    throw new Error(`Unknown template "${template}". Use: ${TEMPLATES.join(" | ")}`);
  }

  // 1. Create track
  log(`Creating track "${trackName}"...`);
  const createResult = await callTool("ppal-create-track", { type: "midi", name: trackName });
  let trackIndex = parseTrackIndex(createResult);

  if (trackIndex === null) {
    const liveSetResult = await callTool("ppal-read-live-set", { include: ["tracks"] });
    trackIndex = findTrackIndex(liveSetResult, trackName);
    if (trackIndex === null) {
      throw new Error(`Could not find track "${trackName}" after creation.\n\n${createResult}`);
    }
  }
  log(`Track confirmed at index ${trackIndex}`);

  // 2. Add drum kit
  log(`Adding ${kitDevice}...`);
  await callTool("ppal-create-device", { deviceName: kitDevice, path: `t${trackIndex}` });

  // 3. Read drum map — pitches vary per kit so we look them up rather than assume
  log("Reading drum map...");
  const trackRaw  = await callTool("ppal-read-track", { trackIndex, include: ["drum-map"] });
  const trackData = parseResult(trackRaw);
  const drumMap   = /** @type {Record<string, string>} */ (trackData?.drumMap ?? {});

  const pitches = resolveDrumPitches(drumMap);
  log(`kick=${pitches.kick ?? "?"}, snare=${pitches.snare ?? "?"}, ch=${pitches.closedHat ?? "?"}, oh=${pitches.openHat ?? "?"}`);

  // 4. Build pattern + create clip
  const notes = buildDrumPattern(template, pitches);
  const slot  = `${trackIndex}/${scene}`;
  log(`Creating clip at slot ${slot} (${template})...`);
  await callTool("ppal-create-clip", { slot, length: "4:0", notes });

  console.log(`trackIndex: ${trackIndex}`);
  console.log(`slot: ${slot}`);
  console.log(`template: ${template}`);
  if (pitches.kick)      console.log(`kick: ${pitches.kick}`);
  if (pitches.snare)     console.log(`snare: ${pitches.snare}`);
  if (pitches.closedHat) console.log(`hat: ${pitches.closedHat}`);
  if (pitches.openHat)   console.log(`open-hat: ${pitches.openHat}`);
}

// ─── build-loop ───────────────────────────────────────────────────────────────

/**
 * Parallel multi-track scaffold: create multiple MIDI tracks with instruments and clips
 * concurrently in one command.
 *
 * Each entry in the JSON array: { name, device, notes?, scene?, length? }
 *
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} _flags  (reserved for future options)
 */
export async function cmdBuildLoop(positional, _flags) {
  const jsonArgs = positional[0];
  if (!jsonArgs) {
    throw new Error(
      `Usage: build-loop '[{"name":"Bass","device":"Analog","notes":"v100 C2 4|1"},...]'`
    );
  }

  const tracks = JSON.parse(jsonArgs);
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error("build-loop expects a non-empty JSON array");
  }

  log(`Scaffolding ${tracks.length} tracks in parallel...`);

  const results = await Promise.all(
    tracks.map(async (t, i) => {
      const { name, device, notes, scene = 0, length = "4:0" } = t;
      if (!name || !device) {
        throw new Error(`Entry ${i}: missing required fields "name" and "device"`);
      }

      log(`[${name}] Creating track...`);
      const createResult = await callTool("ppal-create-track", { type: "midi", name });
      let trackIndex = parseTrackIndex(createResult);

      if (trackIndex === null) {
        const liveSetResult = await callTool("ppal-read-live-set", { include: ["tracks"] });
        trackIndex = findTrackIndex(liveSetResult, name);
        if (trackIndex === null) {
          throw new Error(`[${name}] Could not determine track index after creation`);
        }
      }

      log(`[${name}] Track at index ${trackIndex}, adding ${device}...`);
      await callTool("ppal-create-device", { deviceName: device, path: `t${trackIndex}` });

      const slot = `${trackIndex}/${scene}`;
      log(`[${name}] Creating clip at slot ${slot}...`);
      await callTool("ppal-create-clip", { slot, length, ...(notes ? { notes } : {}) });

      return { name, trackIndex, slot };
    })
  );

  for (const r of results) {
    console.log(`trackIndex: ${r.trackIndex}  slot: ${r.slot}  name: ${r.name}`);
  }
}
