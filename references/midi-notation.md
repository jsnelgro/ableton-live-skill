---
name: midi-notation
description: Ready-to-use drum and chord MIDI templates for Producer Pal. Load when you need a starting point for drum patterns or chord progressions. For full MIDI syntax reference, load producer-pal-skills.md instead.
---

# MIDI Templates

## Notation Quick Reference

**Sharps/flats:** use `#` and `b` — e.g. `C#3`, `F#4`, `Bb2`. Never guess the enharmonic equivalent.

**Bar copy syntax:**
```
@2-4=1          # copy bar 1 to bars 2, 3, 4
@5-8=1-4        # tile bars 1–4 across bars 5–8 (repeat a 4-bar phrase)
@9=4            # copy bar 4 to bar 9
```

## Drum Pattern (4-on-the-floor)

Read the drum map first (`ppal-read-track` with `"include": ["drum-map"]`) to get correct pitches, then adapt:

```
# Example pitches — replace with actual values from drum map
v110 t/4 C1 1|1          # accented kick beat 1
v95 C1 1|2,3,4            # kick beats 2,3,4
v100 Eb1 1|2,4            # snare backbeat
v80 D2 1|1,2,3,4          # on-beat closed hats
v60 D2 1|1.5,2.5,3.5      # off-beat closed hats
v70 Gb2 1|4.5             # open hat on "and" of 4
@2-4=1                    # copy to bars 2-4
```

## Chord Stabs

```
# Stabs on beats 1, 2.5, 3 — t/2 = 8th note duration
t/2 v95
A3 C4 E4 G4 1|1,2.5,3     # Am7
F3 A3 C4 E4 2|1,2.5,3     # Fmaj7
C3 E3 G3 B3 3|1,2.5,3     # Cmaj7
G2 B2 D3 F3 4|1,2.5,3     # G7
```
