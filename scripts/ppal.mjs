#!/usr/bin/env node
/**
 * ppal.mjs — Producer Pal CLI client
 * Node.js 22.5+ required (built-in fetch + node:sqlite)
 *
 * Usage: node scripts/ppal.mjs <command> [args]
 * Run with --help for the full command reference.
 */

import { cmdConnect, cmdListTracks, cmdReadTrack, cmdSetTempo, cmdSetKey, cmdRename } from "./commands/live-set.mjs";
import { cmdListTools, cmdDescribe, cmdCall } from "./commands/tools.mjs";
import { cmdScaffoldTrack, cmdDuplicate } from "./commands/tracks.mjs";
import { cmdPlay, cmdCreateClips, cmdUpdateClip, cmdCaptureScene } from "./commands/clips.mjs";
import { cmdListDevices, cmdAddEffect, cmdInsertEffect, cmdSetParam, cmdReadDeviceParams, cmdSetEqBand } from "./commands/devices.mjs";
import { cmdSetVolume, cmdSetSend } from "./commands/mixer.mjs";
import { cmdScaffoldDrums, cmdBuildLoop } from "./commands/drums.mjs";
import { cmdStampToArrangement, cmdReadArrangement } from "./commands/arrangement.mjs";
import { cmdSearchBrowser } from "./commands/search-browser.mjs";

// ─── Arg parsing ──────────────────────────────────────────────────────────────

/**
 * Parse CLI args into positional array and flags map.
 * --flag value       → flags["--flag"] = "value"
 * --flag v1 v2       → flags["--flag"] = ["v1", "v2"]
 * --flag (no values) → flags["--flag"] = []
 * @param {string[]} argv
 * @returns {{ positional: string[], flags: Record<string, string | string[]> }}
 */
function parseArgs(argv) {
  const positional = [];
  const flags = {};
  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const values = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        values.push(argv[++i]);
      }
      flags[arg] = values.length === 1 ? values[0] : values;
    } else {
      positional.push(arg);
    }
    i++;
  }
  return { positional, flags };
}

// ─── Usage ────────────────────────────────────────────────────────────────────

const USAGE = `
Usage: node scripts/ppal.mjs <command> [args]

Commands:
  connect
      Initialize session; prints tempo, scale, version.

  list-tools [--search <query>]
      List all tools. --search filters by name or description.

  list-tracks
      Show all tracks with indices and instruments.

  read-track <N|rtN> [--include <section...>]
      Read a specific track. Use rtN (e.g. rt0) for return tracks.
      Sections: session-clips arrangement-clips drum-map devices
      Default include: session-clips

  list-devices [<trackIndex>] [--search <query>]
      Without trackIndex: list all available instruments and effects.
      With trackIndex: show the device chain on that track (e.g. list-devices 5).

  scaffold-track <name> <device> [--scene N] [--length bar:beat] [--notes <midi>]
      Create a MIDI track, add an instrument, and create a clip.
      Prints trackIndex and slot. Default: scene 0, length 4:0

  scaffold-drums <kitDevice> [--scene N] [--template 4floor|breakbeat] [--name <trackName>]
      Create a drum track, read drum map for real pad pitches, apply template pattern.

  build-loop <jsonArray>
      Parallel multi-track scaffold. Each entry: {name, device, notes?, scene?, length?}

  play <scene N | arrangement | stop>
      Control playback.

  create-clips <jsonArray>
      Create multiple clips in parallel. Accepts a JSON array of ppal-create-clip args.

  describe <toolName>
      Show a tool's description and full input schema.

  call <toolName> [jsonArgs]
      Raw passthrough. jsonArgs is a JSON string, e.g. '{"trackIndex":0}'

  search-browser <query> [--type sample|preset|clip|set] [--limit N]
      Search Ableton browser by filename (reads local SQLite DB).
      Multi-word queries require ALL words to match. Default limit: 20.

  add-effect <trackIndex> <deviceName> [--params "name=value\\n..."]
      Add an audio effect to a track, optionally setting params immediately.

  add-midi-effect <trackIndex> <deviceName> [--params "name=value\\n..."]
      Add a MIDI effect to a track, optionally setting params immediately.

  insert-effect <trackIndex> <deviceName> --at <index> [--params "name=value\\n..."]
  insert-midi-effect <trackIndex> <deviceName> --at <index> [--params "name=value\\n..."]
      Insert an effect at a specific position. Displaces existing devices forward.

  set-param <devicePath> <paramName> <value>
      Set a single device parameter. e.g. set-param t2/d5 Feedback 68

  set-volume <trackIndex|rtN> <value>
      Set track fader. Value: dB (e.g. -6dB, 0dB) or normalized 0-1.
      rtN targets return tracks (rt0 = A-Reverb, rt1 = B-Delay).

  set-send <trackIndex> <A|B|0|1> <value>
      Set send level. Value: dB, normalized 0-1, or percent (e.g. 50%).

  read-device-params <path> [--search <query>]
      List all parameters for a device with current values, ranges, and enum options.

  set-eq-band <devicePath> <band 1-8> [--type <type>] [--freq <hz>] [--gain <db>] [--q <q>] [--off]
      Set EQ Eight band parameters. --q accepts display Q values (binary-searched).

  update-clip <slot> [--notes <midi>] [--mode replace|merge] [--name <n>] [--length <bar:beat>]
      Update a clip's notes and/or settings. Default mode: merge.

  duplicate <track|scene|clip> <trackIndex|sceneIndex|slot> [--name <n>] [--to-slot <slot>] [--without-clips]
      Duplicate a track, scene, or clip.

  capture-scene [--name <n>] [--at <sceneIndex>]
      Capture currently playing session clips into a new scene.

  set-tempo <bpm>
      Set project tempo. Range: 20–999 BPM.

  set-key <root> <scale>
      Set project key and scale. Use "off" to disable.

  rename <track|scene> <index> <name>
      Rename a track or scene by index.

  stamp-to-arrangement [--scenes 0,1,2,...] [--start 1|1] [--length 4:0]
      Stamp session scenes into the arrangement sequentially.

  read-arrangement [--track N]
      Overview of all arrangement clips across all tracks.
`.trim();

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === "--help" || command === "-h") {
    console.log(USAGE);
    return;
  }

  const { positional, flags } = parseArgs(rest);

  switch (command) {
    case "connect":              return cmdConnect();
    case "list-tools":           return cmdListTools(flags);
    case "list-tracks":          return cmdListTracks();
    case "read-track":           return cmdReadTrack(positional, flags);
    case "set-tempo":            return cmdSetTempo(positional);
    case "set-key":              return cmdSetKey(positional);
    case "rename":               return cmdRename(positional);
    case "scaffold-track":       return cmdScaffoldTrack(positional, flags);
    case "duplicate":            return cmdDuplicate(positional, flags);
    case "describe":             return cmdDescribe(positional);
    case "call":                 return cmdCall(positional);
    case "play":                 return cmdPlay(positional);
    case "create-clips":         return cmdCreateClips(positional);
    case "update-clip":          return cmdUpdateClip(positional, flags);
    case "capture-scene":        return cmdCaptureScene(flags);
    case "list-devices":         return cmdListDevices(positional, flags);
    case "add-effect":           return cmdAddEffect(positional, flags, "audio");
    case "add-midi-effect":      return cmdAddEffect(positional, flags, "midi");
    case "insert-effect":        return cmdInsertEffect(positional, flags, "audio");
    case "insert-midi-effect":   return cmdInsertEffect(positional, flags, "midi");
    case "set-param":            return cmdSetParam(positional);
    case "set-volume":           return cmdSetVolume(positional);
    case "set-send":             return cmdSetSend(positional);
    case "read-device-params":   return cmdReadDeviceParams(positional, flags);
    case "set-eq-band":          return cmdSetEqBand(positional, flags);
    case "scaffold-drums":       return cmdScaffoldDrums(positional, flags);
    case "build-loop":           return cmdBuildLoop(positional, flags);
    case "search-browser":       return cmdSearchBrowser(positional, flags);
    case "stamp-to-arrangement": return cmdStampToArrangement(flags);
    case "read-arrangement":     return cmdReadArrangement(flags);
    default:
      console.error(`Unknown command: "${command}"\n\n${USAGE}`);
      process.exit(1);
  }
}

main().catch((err) => {
  const msg = err?.message ?? String(err);
  if (msg.includes("ECONNREFUSED")) {
    console.error("Cannot connect to Producer Pal. Is Ableton Live running with the Producer Pal device?");
  } else {
    console.error(msg);
  }
  process.exit(1);
});
