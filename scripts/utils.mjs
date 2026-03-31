/**
 * utils.mjs — shared helpers for the Producer Pal CLI
 *
 * All command modules import from here so that the HTTP client,
 * response parser, and ID-resolution helpers live in one place.
 */

export const BASE_URL = "http://localhost:3350";

// ─── HTTP Client ──────────────────────────────────────────────────────────────

/** @param {string} path */
export async function httpGet(path) {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

/**
 * Call a Producer Pal tool by name.
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @returns {Promise<string>} result text
 */
export async function callTool(toolName, args = {}) {
  const res = await fetch(`${BASE_URL}/api/tools/${toolName}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const body = await res.json();
  if (body.isError) throw new Error(`Tool error: ${body.result}`);
  return body.result;
}

// ─── Response Parsing ─────────────────────────────────────────────────────────

/**
 * Parse a JS-object-literal result string from the Producer Pal API.
 * The API returns unquoted-key JS syntax (valid JS, not JSON) so we use
 * Function eval. Safe for localhost use only.
 * @param {string} text
 * @returns {unknown | null}
 */
export function parseResult(text) {
  try {
    return Function("return (" + text + ")")();
  } catch {
    return null;
  }
}

/**
 * Extract a named field value from a JS-object-literal string.
 * Handles `id:123`, `id: "abc"`, `id:"abc"`.
 * @param {string} text
 * @param {string} field
 * @returns {string | null}
 */
export function extractField(text, field) {
  const m = text.match(new RegExp(`\\b${field}\\s*:\\s*["']?([^"',\\s}]+)["']?`));
  return m ? m[1] : null;
}

// ─── Track Index Helpers ──────────────────────────────────────────────────────

/**
 * Parse trackIndex from a ppal-create-track response string.
 * Handles formats like `{id:319,trackIndex:8}` or `{"trackIndex":8,...}`.
 * @param {string} resultText
 * @returns {number | null}
 */
export function parseTrackIndex(resultText) {
  const m = resultText.match(/trackIndex[^\d]*(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * Find a track index by name in ppal-read-live-set output.
 * Returns the index of the last matching track (most recently created on duplicate names).
 * @param {string} liveSetText
 * @param {string} name
 * @returns {number | null}
 */
export function findTrackIndex(liveSetText, name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`name:"${escapedName}"[^}]*trackIndex:(\\d+)`),
    new RegExp(`trackIndex:(\\d+)[^}]*name:"${escapedName}"`),
  ];
  let found = null;
  for (const pattern of patterns) {
    for (const m of liveSetText.matchAll(new RegExp(pattern.source, "g"))) {
      found = Number(m[1]);
    }
    if (found !== null) break;
  }
  return found;
}

// ─── Logging ──────────────────────────────────────────────────────────────────

/** Write progress messages to stderr so stdout stays clean for structured output. */
export function log(msg) {
  process.stderr.write(`${msg}\n`);
}
