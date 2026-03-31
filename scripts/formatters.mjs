/**
 * formatters.mjs — Terminal output formatters for ppal commands
 *
 * Each function takes structured data from the Producer Pal API and returns
 * a human-readable string for console output.
 */

// ─── connect ──────────────────────────────────────────────────────────────────

/** @param {object} data */
export function fmtConnect(data) {
  const { producerPalVersion, abletonLiveVersion, liveSet } = data;
  const { tempo, timeSignature, scale, regularTrackCount, returnTrackCount, sceneCount } = liveSet;
  return [
    `Connected · Producer Pal v${producerPalVersion} · Ableton Live ${abletonLiveVersion}`,
    `Tempo ${tempo} BPM · ${timeSignature} · ${scale} · ${sceneCount} scenes`,
    `${regularTrackCount} tracks · ${returnTrackCount} returns`,
    ``,
    `  list-tracks                        all tracks with instruments and clips`,
  ].join("\n");
}

// ─── list-tracks ──────────────────────────────────────────────────────────────

/** @param {object} data */
export function fmtListTracks(data) {
  const { tempo, timeSignature, scale, sceneCount, tracks, returnTracks } = data;

  const rows = tracks.map((t) => {
    const clips = (t.sessionClipCount || 0) + (t.arrangementClipCount || 0);
    const tags = [];
    if (t.state === "muted") tags.push("muted");
    if (t.isArmed) tags.push("armed");
    if (t.playingSlotIndex != null && t.playingSlotIndex >= 0) tags.push("playing");
    return [
      String(t.trackIndex),
      t.name,
      t.type,
      t.instrument || "—",
      clips > 0 ? String(clips) : "—",
      tags.length ? `[${tags.join(", ")}]` : "",
    ];
  });

  const headers = ["#", "Name", "Type", "Instrument", "Clips", ""];
  const colWidths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length))
  );
  const fmt = (row) =>
    row
      .map((cell, i) => (i < row.length - 1 ? cell.padEnd(colWidths[i]) : cell))
      .join("  ")
      .trimEnd();

  const lines = [
    `${tempo} BPM · ${timeSignature} · ${scale} · ${sceneCount} scenes`,
    ``,
    fmt(headers),
    colWidths.map((w) => "─".repeat(w)).join("  "),
    ...rows.map(fmt),
  ];

  if (returnTracks?.length) {
    lines.push(
      ``,
      `Returns: ${returnTracks.map((rt, i) => `${rt.name} (rt${i})`).join(" · ")}`
    );
  }

  lines.push(
    ``,
    `  read-track N                       clips, devices, state`,
    `  read-track N --include drum-map    drum pad pitches`
  );

  return lines.join("\n");
}

// ─── read-track ───────────────────────────────────────────────────────────────

/** @param {object} data */
export function fmtReadTrack(data) {
  const tags = [];
  if (data.isArmed) tags.push("armed");
  if (data.state === "muted") tags.push("muted");
  const tagStr = tags.length ? ` [${tags.join(", ")}]` : "";
  const instrument = data.instrument ? ` · ${data.instrument}` : "";

  const lines = [
    `Track ${data.trackIndex} · ${data.name} · ${data.type}${instrument}${tagStr}`,
  ];

  if (Array.isArray(data.sessionClips)) {
    if (data.sessionClips.length) {
      lines.push(``, `Session clips (${data.sessionClips.length}):`);
      for (const clip of data.sessionClips) {
        const state = clip.playing ? " [playing]" : "";
        lines.push(`  ${clip.slot}  ${clip.name || "(unnamed)"}${state}`);
      }
    } else {
      lines.push(``, `No session clips`);
    }
  }

  if (Array.isArray(data.arrangementClips)) {
    if (data.arrangementClips.length) {
      lines.push(``, `Arrangement clips (${data.arrangementClips.length}):`);
      for (const clip of data.arrangementClips) {
        lines.push(`  ${clip.arrangementStart}  ${clip.name || "(unnamed)"}`);
      }
    }
  }

  if (data.drumMap) {
    const entries = Object.entries(data.drumMap);
    lines.push(``, `Drum map (${entries.length} pads):`);
    for (const [pitch, label] of entries) {
      lines.push(`  ${pitch.padEnd(4)}  ${label}`);
    }
  }

  // Suggest includes that weren't requested
  const hints = [];
  if (!Array.isArray(data.sessionClips))
    hints.push(`read-track ${data.trackIndex} --include session-clips`);
  if (!data.drumMap)
    hints.push(`read-track ${data.trackIndex} --include drum-map`);

  if (hints.length) {
    lines.push(``, `  ` + hints.join(`\n  `));
  }

  return lines.join("\n");
}
