/**
 * mixer.mjs — fader and send level commands
 *
 *   set-volume <trackIndex|rtN> <value>
 *     Set track fader. Value: dB (e.g. -6dB, 0dB, +3dB) or normalized 0-1.
 *     Use rtN for return tracks (e.g. rt0, rt1).
 *
 *   set-send <trackIndex> <A|B|0|1> <value>
 *     Set send level from a track to a return. Value: dB or normalized 0-1.
 */

import { callTool } from "../utils.mjs";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Convert a dB value to Live's normalized fader value (0–1).
 *   0 dB  → 0.85  (unity gain)
 *  +6 dB  → 1.0   (maximum)
 * -inf dB → 0.0   (silence)
 *
 * Below 0 dB: normalized = 0.85 × 10^(dB/60)  (cube-root amplitude curve)
 * Above 0 dB: normalized = 0.85 + (dB/6) × 0.15 (linear up to +6)
 *
 * @param {number} db
 * @returns {number} normalized 0–1
 */
function dbToNormalized(db) {
  if (db <= -70) return 0;
  if (db >= 6) return 1;
  if (db >= 0) return 0.85 + (db / 6) * 0.15;
  return 0.85 * Math.pow(10, db / 60);
}

/**
 * Parse a volume argument: "−6dB", "0dB", "+3dB", or a normalized 0–1 float.
 * @param {string} str
 * @returns {number} normalized 0–1
 */
function parseVolumeArg(str) {
  const s = str.trim();
  if (s.toLowerCase().endsWith("db")) {
    const db = Number(s.slice(0, -2));
    if (isNaN(db)) throw new Error(`Invalid dB value: "${str}"`);
    return dbToNormalized(db);
  }
  const n = Number(s);
  if (!isNaN(n) && n >= 0 && n <= 1) return n;
  throw new Error(`Invalid volume: "${str}". Use dB (e.g. -6dB, 0dB) or normalized 0–1.`);
}

/**
 * Parse a track identifier into a Live API mixer_device path.
 *   "0"–"N"  → regular track
 *   "rt0"    → return track 0  (A-Reverb)
 *   "rt1"    → return track 1  (B-Delay)
 *   "A"/"B"  → return track by letter
 *
 * @param {string} str
 * @returns {{ label: string, mixerPath: string }}
 */
function parseMixerTarget(str) {
  const s = str.toLowerCase();

  if (s.startsWith("rt")) {
    const idx = Number(s.slice(2));
    if (isNaN(idx)) throw new Error(`Invalid return track: "${str}"`);
    return {
      label: `return track ${idx}`,
      mixerPath: `live_set return_tracks ${idx} mixer_device`,
    };
  }

  if (/^[a-z]$/.test(s)) {
    const idx = s.charCodeAt(0) - 97; // 'a'=0, 'b'=1, ...
    return {
      label: `return track ${s.toUpperCase()}`,
      mixerPath: `live_set return_tracks ${idx} mixer_device`,
    };
  }

  const idx = Number(str);
  if (isNaN(idx)) throw new Error(`Invalid track: "${str}". Use a number or rt0/rt1.`);
  return {
    label: `track ${idx}`,
    mixerPath: `live_set tracks ${idx} mixer_device`,
  };
}

// ─── set-volume ───────────────────────────────────────────────────────────────

/**
 * Set a track fader to a dB or normalized value.
 * @param {string[]} positional  [trackSpec, value]
 */
export async function cmdSetVolume(positional) {
  const [trackStr, valueStr] = positional;
  if (!trackStr || !valueStr) {
    throw new Error("Usage: set-volume <trackIndex|rtN> <value>  e.g. set-volume 1 -6dB · set-volume rt0 0dB");
  }

  const { label, mixerPath } = parseMixerTarget(trackStr);
  const normalized = parseVolumeArg(valueStr);

  await callTool("ppal-raw-live-api", {
    operations: [{
      path: `${mixerPath} volume`,
      type: "set_property",
      property: "value",
      value: normalized,
    }],
  });

  const approxDb = normalized <= 0 ? "-inf" :
    normalized <= 0.85 ? `${(60 * Math.log10(normalized / 0.85)).toFixed(1)} dB` :
    `${((normalized - 0.85) / 0.15 * 6).toFixed(1)} dB`;

  console.log(`${label} volume → ${normalized.toFixed(3)} (≈ ${approxDb})`);
}

// ─── set-send ─────────────────────────────────────────────────────────────────

/**
 * Set a send level from a track to a return.
 * @param {string[]} positional  [trackIndex, sendSpec, value]
 */
export async function cmdSetSend(positional) {
  const [trackStr, sendStr, valueStr] = positional;
  if (!trackStr || !sendStr || !valueStr) {
    throw new Error("Usage: set-send <trackIndex> <A|B|0|1> <value>  e.g. set-send 5 A 35% · set-send 5 0 -12dB");
  }

  const trackIndex = Number(trackStr);
  if (isNaN(trackIndex)) throw new Error(`Invalid track index: "${trackStr}"`);

  // Parse send: A=0, B=1, or numeric
  const sendIndex = /^[a-zA-Z]$/.test(sendStr)
    ? sendStr.toUpperCase().charCodeAt(0) - 65
    : Number(sendStr);
  if (isNaN(sendIndex)) throw new Error(`Invalid send: "${sendStr}". Use A, B, or 0, 1.`);

  // Accept "35%" as 35/100 * 0.85 (percent of unity), or dB/normalized directly
  let normalized;
  if (valueStr.trim().endsWith("%")) {
    const pct = Number(valueStr.trim().slice(0, -1));
    if (isNaN(pct)) throw new Error(`Invalid percent: "${valueStr}"`);
    normalized = (pct / 100) * 0.85;
  } else {
    normalized = parseVolumeArg(valueStr);
  }

  await callTool("ppal-raw-live-api", {
    operations: [{
      path: `live_set tracks ${trackIndex} mixer_device sends ${sendIndex}`,
      type: "set_property",
      property: "value",
      value: normalized,
    }],
  });

  const sendLabel = String.fromCharCode(65 + sendIndex);
  console.log(`Track ${trackIndex} → send ${sendLabel}: ${normalized.toFixed(3)}`);
}
