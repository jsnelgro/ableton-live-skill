# ableton-producer-skill

A Claude Code skill for controlling Ableton Live via the [Producer Pal](https://producer-pal.org/) REST API.

## What it does

Gives Claude the ability to interact with an open Ableton Live session — creating tracks, writing MIDI clips, adding devices, managing scenes, and more. Claude uses a local Node.js CLI client (`scripts/ppal.mjs`) to talk to the Producer Pal Max for Live device running at `http://localhost:3350`.

## Requirements

- Ableton Live with the [Producer Pal Max for Live device](https://github.com/adamjmurray/producer-pal/releases) loaded and running
- Node.js 22.5+ (uses built-in `fetch` and `node:sqlite`)

## Usage

Once installed as a Claude Code skill, Claude will automatically use it whenever you ask music-related questions like:

> "Make a 4-bar house loop with drums and bass"
> "Add a reverb to track 2"
> "Set the tempo to 128 BPM and key to A minor"
> "Stamp all scenes to the arrangement"

You can also invoke it directly with `/ableton-producer-skill`.

## CLI reference

The `ppal` CLI (`scripts/ppal.mjs`) is the interface Claude uses. You can also run it yourself:

```bash
node scripts/ppal.mjs --help
node scripts/ppal.mjs connect
node scripts/ppal.mjs list-tracks
node scripts/ppal.mjs set-tempo 128
node scripts/ppal.mjs set-key A Minor
```

Key commands:

| Command | Description |
|---------|-------------|
| `connect` | Confirm connection; print tempo/scale/version |
| `list-tracks` | Show all tracks with indices and instruments |
| `read-track <N>` | Read clips, devices, drum map for a track |
| `list-devices [--search]` | Browse available instruments and effects |
| `scaffold-track <name> <device>` | Create a MIDI track + instrument + clip in one shot |
| `create-clips <json>` | Create multiple clips in parallel |
| `update-clip <slot>` | Update clip notes, name, or length |
| `add-effect <track> <device>` | Add an audio or MIDI effect |
| `play <scene N \| arrangement \| stop>` | Control playback |
| `stamp-to-arrangement` | Copy session scenes into the arrangement |
| `search-browser <query>` | Search the Ableton library (samples, presets) — see note below |
| `call <toolName> [json]` | Raw passthrough to any Producer Pal tool |

### Browser search — heads up

`search-browser` is super hacky and isn't especially useful yet. It works by querying Ableton's local SQLite database directly (`~/Library/Application Support/Ableton/Live Database/Live-files-*.db`). The Ableton LOM doesn't expose a search API, so this is a workaround that reads a private, undocumented database format. It picks the most recently modified `.db` file and queries it read-only.

This means it can break silently if Ableton changes its database schema in a future version. Results also reflect the database state at the time of the last Ableton scan — newly added files may not appear until Ableton re-indexes the library.

Results include a browser path (e.g. `Packs > Drums > Kicks`), not a filesystem path, so files can't be loaded programmatically — you have to locate and drag them in manually from Ableton's browser.

## Project structure

```
scripts/
  ppal.mjs                  # CLI entry point
  commands/
    live-set.mjs            # connect, list-tracks, set-tempo, set-key, rename
    tracks.mjs              # scaffold-track, duplicate
    clips.mjs               # play, create-clips, update-clip, capture-scene
    devices.mjs             # list-devices, add-effect, read-device-params, set-eq-band
    drums.mjs               # scaffold-drums, build-loop
    arrangement.mjs         # stamp-to-arrangement, read-arrangement
    search-browser.mjs      # search-browser
    tools.mjs               # list-tools, describe, call
  formatters.mjs            # shared output formatting
  utils.mjs                 # shared HTTP helpers
references/
  producer-pal-skills.md    # Full MIDI syntax and transform reference
  rest-api.md               # Raw Producer Pal tool reference
  midi-notation.md          # Note/timing notation guide
SKILL.md                    # Claude skill definition (loaded automatically)
```

## License

MIT
