# ppal CLI — Backlog

## Done

- [x] `connect` — initialize session, print tempo/scale/version
- [x] `list-tools [--search]` — list/filter API tools
- [x] `list-tracks` — show all tracks with indices and instruments
- [x] `read-track <N> [--include]` — read a track's clips, devices, drum map
- [x] `list-devices [--search]` — list available instruments and effects
- [x] `scaffold-track <name> <device>` — create MIDI track + instrument + clip in one shot
- [x] `play <scene N | arrangement | stop>` — control playback
- [x] `create-clips <jsonArray>` — create multiple clips in parallel
- [x] `describe <toolName>` — show tool schema
- [x] `call <toolName> [jsonArgs]` — raw passthrough
- [x] `search-browser <query>` — search Ableton browser (local SQLite)
- [x] `add-effect <trackIndex> <deviceName>` — add an audio effect to a track
- [x] `add-midi-effect <trackIndex> <deviceName>` — add a MIDI effect to a track
- [x] `update-clip <slot> [--notes] [--mode] [--name] [--length]` — update clip notes and settings
- [x] `duplicate <track|scene|clip> <index|slot> [options]` — duplicate objects
- [x] `capture-scene [--name] [--at]` — capture playing session clips into a new scene
- [x] `read-device-params <path> [--search]` — readable device param listing with values, ranges, enums
- [x] `set-eq-band <path> <band> [--type] [--freq] [--gain] [--q] [--off]` — EQ Eight band control with Q binary search
- [x] `add-effect/add-midi-effect --params` — add device and set params in one step

- [x] `set-tempo <bpm>` — set project tempo
- [x] `set-key <root> <scale>` — set project key/scale ("off" to disable)
- [x] `rename <track|scene> <index> <name>` — rename by index

## Todo

- [x] `scaffold-drums <kitDevice> [--scene N] [--template 4floor|breakbeat]` — read drum map + apply named template pattern
- [x] `build-loop <jsonArray of {name, device, notes}>` — parallel multi-track scaffold in one command

## Friction / Bugs from session

- [x] **`set-tempo`, `set-key`, `rename` not surfaced** — added all three to the SKILL.md command reference block so they're visible at a glance.

- [x] **`stamp-to-arrangement [--scenes 0,1,2,...] [--start 1|1] [--length 4:0]`** — implemented in `commands/arrangement.mjs`, wired into ppal CLI. Auto-spaces scenes sequentially; reads IDs and stamps all in parallel.

- [x] **`read-arrangement [--track N]`** — implemented in `commands/arrangement.mjs`. Shows all arrangement clips across all tracks in one overview.

- [x] **Sharp notation clarification in docs** — documented in SKILL.md (API Conventions) and midi-notation.md: use `#` and `b` (e.g. `C#3`, `F#4`, `Bb2`).

- [x] **`@` multi-bar copy syntax** — documented in SKILL.md (API Conventions) and midi-notation.md: `@5-8=1-4` tiles bars 1–4 across bars 5–8.
