/**
 * devices.mjs — device and effect commands
 *
 *   list-devices [<trackIndex>] [--search <query>]
 *     Without trackIndex: list available instruments and effects.
 *     With trackIndex: show devices currently on that track.
 *
 *   add-effect <trackIndex> <deviceName> [--params "name=value\n..."]
 *   add-midi-effect <trackIndex> <deviceName> [--params "name=value\n..."]
 *     Add an audio or MIDI effect to a track, optionally setting params immediately.
 *
 *   insert-effect <trackIndex> <deviceName> --at <index> [--params "name=value\n..."]
 *   insert-midi-effect <trackIndex> <deviceName> --at <index> [--params "name=value\n..."]
 *     Insert an effect at a specific position in the device chain. Moves existing
 *     devices forward by reading, deleting, and re-adding them.
 *
 *   set-param <devicePath> <paramName> <value>
 *     Set a single parameter on a device. e.g. set-param t2/d5 Feedback 68
 *
 *   read-device-params <path> [--search <query>]
 *     Print all device parameters with current values, ranges, and enum options.
 *
 *   set-eq-band <devicePath> <band 1-8> [--type] [--freq] [--gain] [--q] [--off]
 *     Set EQ Eight band parameters. Q is resolved via binary search.
 */

import { callTool, parseResult, extractField, log } from "../utils.mjs";

// ─── list-devices ─────────────────────────────────────────────────────────────

/**
 * List available devices (no trackIndex) or devices on a specific track (with trackIndex).
 * @param {string[]} positional  e.g. [] | ["5"] | ["kick"]
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdListDevices(positional, flags) {
  const first = positional[0];
  const trackIndex = first !== undefined && !isNaN(Number(first)) ? Number(first) : null;

  // If a track index was given, show the device chain on that track
  if (trackIndex !== null) {
    const raw = await callTool("ppal-read-track", { trackIndex, include: ["devices"] });
    const data = parseResult(raw);
    if (!data) { console.log(raw); return; }
    const devices = data.devices ?? [];
    if (devices.length === 0) {
      console.log(`Track ${trackIndex} has no devices`);
      return;
    }
    console.log(`Track ${trackIndex} · ${data.name} · ${devices.length} device(s)\n`);
    for (const d of devices) {
      console.log(`  ${d.path.padEnd(8)}  ${d.type}${d.name ? ` "${d.name}"` : ""}`);
    }
    return;
  }

  // Otherwise list all available device names, optionally filtered
  const raw = await callTool("ppal-create-device", {});
  const data = parseResult(raw);
  if (!data) { console.log(raw); return; }

  const { instruments = [], midiEffects = [], audioEffects = [] } = data;
  const filter = /** @type {string | undefined} */ (flags["--search"] ?? (first && isNaN(Number(first)) ? first : undefined));

  const categories = {
    instruments,
    "midi effects": midiEffects,
    "audio effects": audioEffects,
  };

  let anyOutput = false;
  for (const [label, items] of Object.entries(categories)) {
    const matches = filter
      ? items.filter((name) => name.toLowerCase().includes(filter.toLowerCase()))
      : items;
    if (matches.length === 0) continue;
    console.log(`${label} (${matches.length}):`);
    for (const name of matches) console.log(`  ${name}`);
    anyOutput = true;
  }

  if (!anyOutput) {
    console.log(`No devices found${filter ? ` matching "${filter}"` : ""}`);
  }
}

// ─── add-effect / add-midi-effect ─────────────────────────────────────────────

/**
 * Add an audio or MIDI effect to a track, optionally setting params immediately.
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 * @param {"audio" | "midi"} effectType
 */
export async function cmdAddEffect(positional, flags, effectType) {
  const [trackIndexStr, ...rest] = positional;
  const deviceName = rest.join(" ");
  const trackIndex = Number(trackIndexStr);
  if (isNaN(trackIndex) || !deviceName) {
    const cmd = effectType === "midi" ? "add-midi-effect" : "add-effect";
    throw new Error(`Usage: ${cmd} <trackIndex> <deviceName> [--params "name=value\\n..."]`);
  }
  if (effectType === "midi") {
    const trackRaw = await callTool("ppal-read-track", { trackIndex, include: [] });
    const trackData = parseResult(trackRaw);
    const trackType = trackData?.type ?? extractField(trackRaw, "type");
    if (trackType && trackType !== "midi") {
      throw new Error(`Track ${trackIndex} is an ${trackType} track — MIDI effects can only be added to MIDI tracks`);
    }
  }

  log(`Adding ${deviceName} to track ${trackIndex}...`);
  const createResult = await callTool("ppal-create-device", {
    deviceName,
    path: `t${trackIndex}`,
  });

  const params = /** @type {string | undefined} */ (flags["--params"]);
  if (params) {
    const data = parseResult(createResult);
    // Prefer path (t{N}/d{M}) over id — the path format is reliable for ppal-update-device
    const deviceIndex = data?.deviceIndex;
    const devicePath = deviceIndex != null ? `t${trackIndex}/d${deviceIndex}` : null;
    if (!devicePath) throw new Error(`Could not resolve device path.\n${createResult}`);
    log(`Setting params on device ${devicePath}...`);
    await callTool("ppal-update-device", { path: devicePath, params });
  }

  console.log(createResult);
}

// ─── insert-effect / insert-midi-effect ───────────────────────────────────────

/**
 * Insert an audio or MIDI effect at a specific position in the device chain.
 * Achieves ordering by reading, deleting, and re-adding the displaced devices.
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 * @param {"audio" | "midi"} effectType
 */
export async function cmdInsertEffect(positional, flags, effectType) {
  const [trackIndexStr, ...rest] = positional;
  const deviceName = rest.join(" ");
  const trackIndex = Number(trackIndexStr);
  const atStr = /** @type {string | undefined} */ (flags["--at"]);

  if (isNaN(trackIndex) || !deviceName) {
    const cmd = effectType === "midi" ? "insert-midi-effect" : "insert-effect";
    throw new Error(`Usage: ${cmd} <trackIndex> <deviceName> --at <index> [--params "name=value\\n..."]`);
  }

  // No --at means just append (same as add-effect)
  if (!atStr) return cmdAddEffect(positional, flags, effectType);

  const atIndex = Number(atStr);
  if (isNaN(atIndex) || atIndex < 1) throw new Error("--at must be >= 1 (index 0 is the instrument)");

  // Read current device chain
  const trackRaw = await callTool("ppal-read-track", { trackIndex, include: [] });
  const trackData = parseResult(trackRaw);
  const devices = trackData?.devices ?? [];

  // If inserting at or past end, just append
  if (atIndex >= devices.length) return cmdAddEffect(positional, flags, effectType);

  // Read params for every device that will be displaced (from atIndex to end)
  log(`Reading ${devices.length - atIndex} device(s) to displace...`);
  const displaced = [];
  for (let i = atIndex; i < devices.length; i++) {
    const path = `t${trackIndex}/d${i}`;
    const raw = await callTool("ppal-read-device", { path, include: ["param-values"], maxDepth: 0 });
    const data = parseResult(raw);
    if (!data) throw new Error(`Could not read device at ${path}`);
    // Extract device name from type string: "audio-effect: Drum Buss" → "Drum Buss"
    const name = data.type.replace(/^[^:]+:\s*/, "");
    // Reconstruct params string from param values (skip inactive params)
    const params = (data.parameters ?? [])
      .filter((p) => !p.state)
      .map((p) => `${p.name}=${p.value}`)
      .join("\n");
    displaced.push({ name, params });
  }

  // Add the new device — it will land at the end
  log(`Adding ${deviceName} to track ${trackIndex}...`);
  const createResult = await callTool("ppal-create-device", {
    deviceName,
    path: `t${trackIndex}`,
  });
  const createData = parseResult(createResult);
  const newDeviceIndex = createData?.deviceIndex;

  // Apply params to new device
  const newParams = /** @type {string | undefined} */ (flags["--params"]);
  if (newParams && newDeviceIndex != null) {
    log(`Setting params on device t${trackIndex}/d${newDeviceIndex}...`);
    await callTool("ppal-update-device", { path: `t${trackIndex}/d${newDeviceIndex}`, params: newParams });
  }

  // Delete the displaced devices one by one from atIndex (indices shift down each time)
  log(`Repositioning to index ${atIndex}...`);
  for (let i = 0; i < displaced.length; i++) {
    await callTool("ppal-delete", { type: "device", path: `t${trackIndex}/d${atIndex}` });
  }

  // Re-add displaced devices in original order (each appends to the now-correct tail)
  for (const device of displaced) {
    const addResult = await callTool("ppal-create-device", {
      deviceName: device.name,
      path: `t${trackIndex}`,
    });
    const addData = parseResult(addResult);
    const addedIndex = addData?.deviceIndex;
    if (device.params && addedIndex != null) {
      await callTool("ppal-update-device", {
        path: `t${trackIndex}/d${addedIndex}`,
        params: device.params,
      });
    }
  }

  console.log(`${deviceName} inserted at index ${atIndex} on track ${trackIndex}`);
}

// ─── set-param ────────────────────────────────────────────────────────────────

/**
 * Set a single parameter on a device by path.
 * @param {string[]} positional  [devicePath, paramName, value]
 */
export async function cmdSetParam(positional) {
  const [devicePath, ...rest] = positional;
  // Last token is the value; everything in between is the param name (handles names with spaces)
  const value = rest[rest.length - 1];
  const paramName = rest.slice(0, -1).join(" ");

  if (!devicePath || !paramName || value === undefined) {
    throw new Error('Usage: set-param <devicePath> <paramName> <value>  e.g. set-param t2/d5 Feedback 68');
  }

  await callTool("ppal-update-device", { path: devicePath, params: `${paramName}=${value}` });
  console.log(`${devicePath}  ${paramName} → ${value}`);
}

// ─── read-device-params ───────────────────────────────────────────────────────

/**
 * Print device parameters in a readable format.
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdReadDeviceParams(positional, flags) {
  const [path] = positional;
  if (!path) throw new Error("Usage: read-device-params <path> [--search <query>]");
  const args = { path, include: ["param-values"], maxDepth: 0 };
  const search = /** @type {string | undefined} */ (flags["--search"]);
  if (search) args.paramSearch = search;

  const raw = await callTool("ppal-read-device", args);
  const data = parseResult(raw);
  if (!data) { console.log(raw); return; }

  const lines = [`${data.type} · ${data.path}`, ``];
  for (const p of data.parameters) {
    const state = p.state ? ` (${p.state})` : "";
    if (p.options) {
      lines.push(`  ${p.name.padEnd(28)} ${String(p.value).padEnd(16)} [${p.options.join(" | ")}]${state}`);
    } else {
      const unit = p.unit ? ` ${p.unit}` : "";
      const range = p.min != null ? `  (${p.min}–${p.max}${unit})` : "";
      lines.push(`  ${p.name.padEnd(28)} ${String(p.value)}${unit}${range}${state}`);
    }
  }
  console.log(lines.join("\n"));
}

// ─── set-eq-band ──────────────────────────────────────────────────────────────

/**
 * Binary-search the normalized 0–1 value that produces a target display value
 * for a device parameter. Writes to the device on each probe.
 *
 * Works for any monotonically-increasing normalized parameter (e.g. EQ Eight Q).
 *
 * @param {string} devicePath
 * @param {string} paramName
 * @param {number} target        desired display value
 * @param {number} [tolerance]   fractional tolerance, default 0.01 (1%)
 * @returns {Promise<{normalized: number, actual: number}>}
 */
async function binarySearchParam(devicePath, paramName, target, tolerance = 0.01) {
  let lo = 0, hi = 1, normalized = 0.5, actual = NaN;

  for (let i = 0; i < 25; i++) {
    normalized = (lo + hi) / 2;
    await callTool("ppal-update-device", { path: devicePath, params: `${paramName}=${normalized}` });
    const raw = await callTool("ppal-read-device", {
      path: devicePath, include: ["param-values"], maxDepth: 0, paramSearch: paramName,
    });
    const data = parseResult(raw);
    actual = data?.parameters?.[0]?.value;
    if (actual == null) throw new Error(`Could not read "${paramName}" on ${devicePath}`);

    if (Math.abs(actual - target) / target < tolerance) break;
    if (actual < target) lo = normalized;
    else hi = normalized;
  }

  return { normalized, actual };
}

/**
 * Set an EQ Eight band with human-readable params.
 * Q is resolved via binary search — pass the desired display Q value directly.
 * Supports EQ Eight only (band naming "N Filter Type A", etc.)
 *
 * @param {string[]} positional   [devicePath, bandNumber]
 * @param {Record<string, string | string[]>} flags
 *   --type  <filter type>    e.g. "Bell", "High Pass 48dB", "Low Shelf"
 *   --freq  <hz>             frequency in Hz
 *   --gain  <db>             gain in dB
 *   --q     <value>          Q in display units (binary-searched)
 *   --off                    disable this band
 */
export async function cmdSetEqBand(positional, flags) {
  const [devicePath, bandStr] = positional;
  const band = Number(bandStr);
  if (!devicePath || isNaN(band) || band < 1 || band > 8) {
    throw new Error(
      "Usage: set-eq-band <devicePath> <band 1-8> [--type <type>] [--freq <hz>] [--gain <db>] [--q <q>] [--off]"
    );
  }

  // Build direct params (everything except Q)
  const directParams = [];
  if ("--off" in flags) {
    directParams.push(`${band} Filter On A=Off`);
  } else if (flags["--type"] || flags["--freq"] || flags["--gain"]) {
    directParams.push(`${band} Filter On A=On`);
  }
  if (flags["--type"]) directParams.push(`${band} Filter Type A=${flags["--type"]}`);
  if (flags["--freq"]) directParams.push(`${band} Frequency A=${flags["--freq"]}`);
  if (flags["--gain"]) directParams.push(`${band} Gain A=${flags["--gain"]}`);

  if (directParams.length > 0) {
    await callTool("ppal-update-device", { path: devicePath, params: directParams.join("\n") });
  }

  // Q requires binary search since EQ Eight's Q is non-linearly normalized 0–1
  if (flags["--q"]) {
    const targetQ = Number(flags["--q"]);
    if (isNaN(targetQ) || targetQ <= 0) throw new Error("--q must be a positive number");
    const paramName = `${band} Q A`;
    log(`Calibrating Q (target: ${targetQ})...`);
    const { normalized, actual } = await binarySearchParam(devicePath, paramName, targetQ);
    log(`Q set: display ${actual.toFixed(3)} (normalized ${normalized.toFixed(4)})`);
  }

  // Print final state of all band params
  const raw = await callTool("ppal-read-device", {
    path: devicePath, include: ["param-values"], maxDepth: 0, paramSearch: `${band} `,
  });
  const data = parseResult(raw);
  if (data) {
    data.parameters
      .filter((p) => p.name.startsWith(`${band} `) && p.name.endsWith(" A"))
      .forEach((p) => log(`  ${p.name.padEnd(22)} ${p.value}${p.unit ?? ""}`));
  }
  console.log(`Band ${band} updated on ${devicePath}`);
}
