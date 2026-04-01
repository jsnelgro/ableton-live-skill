---
name: ableton-producer-skill
description: Control Ableton Live via the Producer Pal REST API. Use whenever the user wants to make music, build a loop, add clips, change tempo, fire scenes, add devices, or interact with Ableton Live in any way. Trigger on phrases like "make a loop", "add a drum pattern", "set the tempo", "play scene", "create a track", "add a synth", or any request involving clips, tracks, or Live Set manipulation. Always use this skill — do NOT attempt to call the REST API ad hoc without it.
---

# Ableton Producer Skill

Control Ableton Live via the Producer Pal REST API at `http://localhost:3350`.

**Script path:** `.claude/skills/ableton-producer-skill/scripts/ppal.mjs`
Use `ppal` as shorthand in examples below — substitute the full path when running commands.

## Orientation

Always run these steps before making changes:

1. **Connect** — `ppal connect` — confirms tempo/scale/version
2. **Read Live Set** — `ppal list-tracks` — track names, indices, instruments
3. **Read drum map before writing drum MIDI** — `ppal read-track N --include drum-map` — pad pitches vary per kit; never assume General MIDI
4. **Check available devices before adding one** — `ppal list-devices` — lists all instruments and effects by category; never assume a device name is available
5. **Check a track's current device chain** — `ppal list-devices N` — shows devices on that track with paths (e.g. `t5/d2`)

## Script Client

Use `ppal` for all operations. Run `ppal --help` for the full command reference.

```bash
ppal connect
ppal list-tracks
ppal list-tools --search drum
ppal read-track 1 --include session-clips drum-map
ppal list-devices                    # all instruments and effects
ppal list-devices --search rack      # filter by name
ppal scaffold-track "Bass" "Analog" --scene 0 --length 4:0 --notes "..."
ppal play scene 0
ppal play stop
ppal create-clips '[{"slot":"0/0","length":"4:0","notes":"..."},{"slot":"1/0",...}]'
ppal add-effect 2 "Auto Filter"
ppal add-effect 5 Compressor --params "Threshold=-18\nRatio=3.5\nAttack=40\nRelease=150"
ppal add-midi-effect 0 "Arpeggiator"
ppal insert-effect 5 Overdrive --at 1                  # insert before existing effects (not at end)
ppal insert-effect 5 Overdrive --at 1 --params "Drive=18\nDry/Wet=65"
ppal set-param t5/d2 "Dry/Wet" 65                      # set a single device param by path
ppal set-param t2/d1 Feedback 72
ppal set-volume 1 -4dB                                 # set track fader in dB
ppal set-volume 6 0dB                                  # 0dB = normalized 0.85 (unity)
ppal set-volume rt0 -6dB                               # return track (rt0=A, rt1=B)
ppal set-send 5 A 40%                                  # send track 5 → return A at 40% of unity
ppal set-send 5 B -12dB
ppal list-devices 5                                    # show device chain on track 5 with paths
ppal update-clip 0/0 --notes "v100 C3 1|1,3" --mode replace
ppal duplicate track 2 --name "Bass Copy"
ppal duplicate scene 0 --name "Chorus"
ppal duplicate clip 0/0 --to-slot 0/1
ppal capture-scene --name "Drop"
ppal read-device-params t5/d1
ppal read-device-params t5/d1 --search "Filter Type"
ppal set-eq-band t5/d1 1 --type "High Pass 48dB" --freq 45
ppal set-eq-band t5/d1 3 --type Bell --freq 280 --gain -2.5 --q 1.5
ppal set-eq-band t5/d1 5 --type "High Shelf" --freq 5000 --gain -2
ppal set-tempo 120
ppal set-key G Major
ppal set-key off
ppal rename scene 0 "Intro"
ppal rename track 2 "Synth Lead"
ppal stamp-to-arrangement                              # all scenes with clips → arrangement, 4 bars each
ppal stamp-to-arrangement --scenes 0,1,2,3 --start 1|1 --length 4:0
ppal read-arrangement                                  # overview of all arrangement clips
```

Key points:
- `scaffold-track` resolves `trackIndex` from the create response — no need to re-read the live set
- `scaffold-track --notes` populates the clip inline, saving a round trip
- `create-clips` fires multiple clips in parallel — use this when building multi-track loops
- `update-clip` resolves the clip ID from the slot automatically — prefer this over `call ppal-update-clip`
- `add-effect` / `add-midi-effect` accept `--params` to set device params in the same step
- `insert-effect` / `insert-midi-effect` use `--at <index>` to place a device at a specific chain position; use this instead of add-effect when order matters (e.g. inserting before reverb)
- `set-param` is the preferred way to update a single device parameter — cleaner than `call ppal-update-device`
- `set-volume` / `set-send` accept dB values (e.g. `-6dB`) or normalized 0–1; use `rtN` for return tracks
- `list-devices N` shows the device chain on a specific track with paths — use this to find device paths before calling `set-param` or `set-eq-band`
- `read-device-params` is the first thing to run when dialing in any device — shows names, values, ranges, enum options; **always read params before writing to avoid setting values in the wrong units or range**
- `set-eq-band` accepts Q in display units and resolves the normalized value via binary search — always use this instead of setting `N Q A` directly
- `duplicate` reads the object first to resolve its ID, then duplicates — works for tracks, scenes, and clips
- `capture-scene` locks currently playing clips into a new scene — use after building a loop in session view
- `call` is the escape hatch for any tool not covered above; use `list-tools --search` to find tool names
- `call ppal-raw-live-api` is fine to use — it exposes the Ableton LOM (Live Object Model) directly, which is stable and well-documented. Use it for anything ppal's higher-level tools don't cover (e.g. browser access, loading clips from files, reading automation)

## Finding Samples and Files

### Searching the Ableton Browser

`search-browser` queries Ableton's local SQLite database directly — no Ableton connection needed, and no setup required. It searches the full library: packs, user library, samples, presets, clips, and sets.

```bash
ppal search-browser kick                             # samples named "kick"
ppal search-browser "kick drum" --type sample        # multi-word: ALL words must match
ppal search-browser "analog bass" --type preset      # search presets
ppal search-browser "drum loop" --type sample --limit 10
ppal search-browser arp --type preset
```

**Return type:** Each result includes the file name and its **browser path** — the location as shown in Ableton's browser sidebar (e.g. `Packs > Drums > Kicks`). This is NOT a filesystem path.

**Workflow when a sample or preset is needed:**
1. Run `search-browser` to find candidates
2. Present the results to the user with their browser paths
3. Ask the user to locate the file in Ableton's browser using the path shown, then drag it into the Live Set
4. Wait for confirmation before continuing

Example prompt to user:
> I found `Kick Hard.wav` in `Packs > Analog Rhythm > Samples > Drums`. Please drag it from Ableton's browser into your project, then let me know which track it landed on.

### Searching a Custom Sample Folder

`ppal-context` can search a user-configured folder for audio files:

```bash
ppal call ppal-context '{"action":"search","search":"kick"}'
```

The folder is configured in the Setup tab of the Producer Pal Max device. If not set up, this returns an error. Use `search-browser` instead when searching the full library.

## API Conventions

- `slot` is `"trackIndex/sceneIndex"` — e.g. `"2/0"`
- `length` uses `"bar:beat"` format — e.g. `"4:0"` for 4 bars
- `deviceName` selects an instrument on creation; omit to list available devices
- **Sharp/flat notation:** use `#` and `b` — e.g. `C#3`, `F#4`, `Bb2`. Never substitute the enharmonic equivalent (don't write `Gb` when you mean `F#`).
- **Bar copy tiling:** `@N-M=P-Q` tiles bars P–Q across the range N–M. Use this instead of writing repeated phrases by hand — e.g. `@5-8=1-4` repeats bars 1–4 as bars 5–8.
- MIDI syntax and time notation: see `references/producer-pal-skills.md`

## MIDI Templates

### Drum Pattern (4-on-the-floor)

Read the drum map first to get correct pitches, then adapt:

```
# Example pitches — replace with actual values from drum map
v110 t1 C1 1|1,3          # kick on 1 and 3
v100 Eb1 1|2,4             # snare backbeat
t0.5 v80 D2 1|1x8          # 8th-note closed hats (8 notes, 0.5 beat step)
@2-4=1                     # copy bar 1 to bars 2–4
t1 v90 Gb2 2|4.5 4|4.5     # open hat on "and" of 4 in bars 2 and 4
v0 t0.5 D2 2|4.5 4|4.5     # delete closed hat where open hat lands
```

### Chord Stabs

```
# Stabs on beats 1, 2.5, 3 — t/2 = 8th note duration
t/2 v95
A3 C4 E4 G4 1|1,2.5,3     # Am7
F3 A3 C4 E4 2|1,2.5,3     # Fmaj7
C3 E3 G3 B3 3|1,2.5,3     # Cmaj7
G2 B2 D3 F3 4|1,2.5,3     # G7
```

## References

Load these on demand — only when the above doesn't cover what you need:

| File | When to load |
|------|-------------|
| `references/producer-pal-skills.md` | Full MIDI syntax, transforms, device paths, audio clips |
| `references/rest-api.md` | Raw tool reference — needed for obscure `call` args |
