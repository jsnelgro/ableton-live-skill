/**
 * search-browser.mjs — search-browser command + Ableton browser database queries.
 *
 * Ableton maintains a local SQLite database of all library assets (samples, presets,
 * clips, sets) at ~/Library/Application Support/Ableton/Live Database/Live-files-*.db.
 * This module queries it directly since the LOM exposes no search API.
 *
 * Results include the browser path (as shown in Ableton's sidebar), which the user
 * can use to locate and drag the file into their Live Set manually.
 */

import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// ─── Type Map ─────────────────────────────────────────────────────────────────

/**
 * Known file_type FourCC integers → { label, category }.
 * file_type is a big-endian 4-byte int encoding the file extension, e.g. 2002875949 = "wav-".
 * @type {Map<number, { label: string, category: "sample" | "preset" | "clip" | "set" }>}
 */
export const BROWSER_TYPES = new Map([
  [2002875949, { label: "wav",  category: "sample"  }],
  [1634297446, { label: "aif",  category: "sample"  }],
  [1869047670, { label: "ogg",  category: "sample"  }],
  [1633973805, { label: "adv",  category: "preset"  }],
  [1633969965, { label: "adg",  category: "preset"  }],
  [1634169389, { label: "agr",  category: "preset"  }],
  [1634562093, { label: "amp",  category: "preset"  }],
  [1634493229, { label: "alc",  category: "clip"    }],
  [1634497325, { label: "als",  category: "set"     }],
]);

/** Decode a FourCC integer to its 4-char string (fallback for unknown types). */
function decodeFourCC(n) {
  return [24, 16, 8, 0].map(s => String.fromCharCode((n >> s) & 0xFF)).join("").trim();
}

// ─── DB Locator ───────────────────────────────────────────────────────────────

/**
 * Find the most recently modified Ableton browser database file.
 * Ableton keeps multiple versioned DB files; the active one has the newest mtime.
 * @returns {string} absolute path to the active .db file
 * @throws {Error} if no database file is found
 */
export function findAbletonDb() {
  const dbDir = join(homedir(), "Library", "Application Support", "Ableton", "Live Database");

  let entries;
  try {
    entries = readdirSync(dbDir);
  } catch {
    throw new Error(`Ableton Live Database not found at: ${dbDir}`);
  }

  const dbFiles = entries
    .filter(name => /^Live-files-\d+\.db$/.test(name))
    .map(name => {
      const fullPath = join(dbDir, name);
      return { fullPath, mtime: statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  if (!dbFiles.length) throw new Error("No Ableton browser database files found.");
  return dbFiles[0].fullPath;
}

// ─── Search ───────────────────────────────────────────────────────────────────

/**
 * @typedef {{ name: string, type: string, category: string, browserPath: string, useCount: number }} BrowserResult
 */

/**
 * Search the Ableton browser database by filename.
 *
 * Multi-word queries (e.g. "kick drum", "analog bass pad") require ALL words to
 * appear in the filename — words are ANDed, not ORed.
 *
 * Results are sorted by use count (most-used first) then alphabetically.
 * The browserPath field shows the location as it appears in Ableton's sidebar
 * (e.g. "Packs > Drums > Kicks") so the user can locate and drag the file manually.
 *
 * @param {string} query - one or more words to search for in filename
 * @param {{ type?: string, limit?: number, dbPath?: string }} [options]
 * @returns {Promise<BrowserResult[]>}
 */
export async function searchBrowser(query, options = {}) {
  const { type, limit = 20, dbPath: dbPathOverride } = options;

  // Resolve --type flag to file_type integers
  const allSearchableIds = [...BROWSER_TYPES.keys()];
  let typeIds = allSearchableIds;
  if (type) {
    const cat = type.toLowerCase();
    typeIds = allSearchableIds.filter(id => BROWSER_TYPES.get(id)?.category === cat);
    if (!typeIds.length) throw new Error(
      `Unknown type "${type}". Valid: sample, preset, clip, set`
    );
  }

  const dbPath = dbPathOverride ?? findAbletonDb();

  // Lazy import — only loads node:sqlite when search-browser is actually called,
  // avoiding any startup cost or warnings for other commands.
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath, { readonly: true });

  try {
    // Split query into words and build one LIKE condition per word (AND logic).
    // Escape LIKE special chars (%, _, \) so user input is always treated literally.
    const words = query.trim().split(/\s+/).filter(Boolean);
    const escaped = words.map(w => `%${w.replace(/[%_\\]/g, c => `\\${c}`)}%`);

    const wordConditions = escaped.map(() => `LOWER(f.name) LIKE LOWER(?) ESCAPE '\\'`).join("\n      AND ");

    const sql = `
      SELECT
        f.name,
        f.file_type,
        f.use_count,
        parent.name  AS parent_name,
        gp.name      AS grandparent_name,
        p.name       AS place_name
      FROM files f
      LEFT JOIN files parent ON parent.file_id = f.parent_id
      LEFT JOIN files gp     ON gp.file_id = parent.parent_id
      LEFT JOIN places p     ON p.file_id = f.place_id
      WHERE ${wordConditions}
        AND f.file_type IN (${typeIds.join(",")})
      ORDER BY f.use_count DESC, LOWER(f.name)
      LIMIT ?
    `;

    const rows = db.prepare(sql).all(...escaped, limit);

    return rows.map(r => {
      const typeInfo = BROWSER_TYPES.get(r.file_type);
      const breadcrumbs = [r.place_name, r.grandparent_name, r.parent_name].filter(Boolean);
      return {
        name:        r.name,
        type:        typeInfo ? typeInfo.label : decodeFourCC(r.file_type),
        category:    typeInfo?.category ?? "unknown",
        browserPath: breadcrumbs.length ? breadcrumbs.join(" > ") : "—",
        useCount:    r.use_count ?? 0,
      };
    });
  } finally {
    db.close();
  }
}

// ─── Formatter ────────────────────────────────────────────────────────────────

/**
 * Format search results as an aligned table.
 * @param {BrowserResult[]} results
 * @param {string} query
 * @returns {string}
 */
export function fmtBrowserSearch(results, query) {
  if (!results.length) return `No results for "${query}"`;

  const tableRows = results.map(r => [
    r.name,
    r.type,
    r.browserPath,
    String(r.useCount),
  ]);

  const headers = ["Name", "Type", "Browser Path", "Used"];
  const colWidths = headers.map((h, i) =>
    Math.max(h.length, ...tableRows.map(row => row[i].length))
  );
  const fmt = row =>
    row.map((cell, i) => i < row.length - 1 ? cell.padEnd(colWidths[i]) : cell).join("  ").trimEnd();

  return [
    fmt(headers),
    colWidths.map(w => "─".repeat(w)).join("  "),
    ...tableRows.map(fmt),
    ``,
    `${results.length} result(s) for "${query}"`,
    ``,
    `Locate the file in Ableton's browser using the path above, then drag it into your Live Set.`,
  ].join("\n");
}

// ─── Command ──────────────────────────────────────────────────────────────────

/**
 * @param {string[]} positional
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdSearchBrowser(positional, flags) {
  const query = positional[0];
  if (!query) throw new Error(
    "Usage: search-browser <query> [--type sample|preset|clip|set] [--limit N]"
  );
  const type  = /** @type {string | undefined} */ (flags["--type"]);
  const limit = Math.max(1, parseInt(String(flags["--limit"] ?? "20"), 10) || 20);
  console.log(fmtBrowserSearch(await searchBrowser(query, { type, limit }), query));
}
