/**
 * tools.mjs — raw API / tool discovery commands
 *
 *   list-tools [--search <query>]
 *   describe <toolName>
 *   call <toolName> [jsonArgs]
 */

import { httpGet, callTool } from "../utils.mjs";

/**
 * @param {Record<string, string | string[]>} flags
 */
export async function cmdListTools(flags) {
  const search = /** @type {string | undefined} */ (flags["--search"]);
  const { tools } = await httpGet("/api/tools");

  const matches = search
    ? tools.filter(
        (t) =>
          t.name.includes(search) ||
          t.description.toLowerCase().includes(search.toLowerCase())
      )
    : tools;

  if (matches.length === 0) {
    console.log(`No tools found${search ? ` matching "${search}"` : ""}`);
    return;
  }

  for (const tool of matches) {
    const firstLine = tool.description.split("\n")[0];
    const desc = firstLine.length > 72 ? firstLine.slice(0, 72) + "…" : firstLine;
    console.log(`${tool.name}`);
    console.log(`  ${desc}`);
  }
  console.log(`\n${matches.length} tool(s)${search ? ` matching "${search}"` : ""}`);
}

/**
 * @param {string[]} positional
 */
export async function cmdDescribe(positional) {
  const [toolName] = positional;
  if (!toolName) throw new Error("Usage: describe <toolName>");
  const { tools } = await httpGet("/api/tools");
  const tool = tools.find((t) => t.name === toolName);
  if (!tool) throw new Error(`Unknown tool: "${toolName}"`);
  console.log(`${tool.name} — ${tool.description}\n`);
  console.log(JSON.stringify(tool.inputSchema, null, 2));
}

/**
 * @param {string[]} positional
 */
export async function cmdCall(positional) {
  const [toolName, jsonArgs] = positional;
  if (!toolName) throw new Error("Usage: call <toolName> [jsonArgs]");
  const args = jsonArgs ? JSON.parse(jsonArgs) : {};
  const result = await callTool(toolName, args);
  console.log(result);
}
