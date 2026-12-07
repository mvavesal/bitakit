import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyEdits, modify } from 'jsonc-parser';
import { defaultMarketplaceUrl, tokenVariable } from './marketplace-client.mjs';

// The project's MCP configuration (`.mcp.json` at the project root, the format Claude Code and
// other coding agents read): `bitakit marketplace init` and the package generator add the
// marketplace's MCP server to it, so an agent that opens the project can search the catalog and
// read the publishing guide without anybody setting it up.

/** The project file coding agents read their MCP servers from. */
export const mcpConfigFile = '.mcp.json';
/** The name of the marketplace's MCP server in a project's configuration. */
export const marketplaceMcpServer = 'bitakit-marketplace';

/**
 * The marketplace's MCP server as a project names it: the default marketplace's `/mcp` address
 * over HTTP. The publisher key is never written: the header expands `BITAKIT_MARKETPLACE_TOKEN`
 * from the environment when the agent starts and is an empty bearer without it, which the server
 * answers like no key (the catalog tools only).
 */
export function marketplaceMcpEntry() {
  return {
    type: 'http',
    url: `${defaultMarketplaceUrl}/mcp`,
    headers: { Authorization: `Bearer \${${tokenVariable}:-}` },
  };
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A JSON object's text with members added to the object at `keys` (a path of member names from
 * the root; objects missing on the way are created). Only names the object lacks are added, at
 * its end; a member that exists is never changed. The edit is made in the text with
 * `jsonc-parser`: the file keeps its indentation, key order and line endings, and only the lines
 * the new members touch are laid out again (an object written on one line there opens up).
 *
 * Returns the new text, `text` itself when nothing was missing, and undefined when the text is
 * not a JSON object or a value on the path is not an object (the caller leaves the file alone).
 */
export function addJsonMembers(text, keys, members) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  let holder = parsed;
  for (const key of keys) {
    // The rest of the path does not exist yet: the library creates it with the first member.
    if (!Object.hasOwn(holder, key)) {
      holder = {};
      break;
    }
    if (!isRecord(holder[key])) return undefined;
    holder = holder[key];
  }
  const missing = Object.entries(members).filter(([name]) => !Object.hasOwn(holder, name));
  if (!missing.length) return text;
  // The file's own indentation and line ending; two spaces for a file written on one line.
  const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
  const formattingOptions = {
    insertSpaces: !indent.includes('\t'),
    tabSize: indent.includes('\t') ? 1 : indent.length,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  };
  let result = text;
  for (const [name, value] of missing)
    result = applyEdits(result, modify(result, [...keys, name], value, { formattingOptions }));
  return result;
}

/**
 * Adds the marketplace's MCP server to the project's `.mcp.json`. A missing file is created; an
 * existing one gains only the `bitakit-marketplace` entry: its other servers and an entry of that
 * name it already has (whatever it says) keep their values.
 *
 * Returns `{ file, state }` with `file` relative to `root` and `state` one of `created`,
 * `updated` or `kept`. A file that is not a JSON object, or whose `mcpServers` is not one, is
 * kept untouched and the result carries `problem`, a sentence with what to add by hand.
 */
export async function writeMcpConfig(root) {
  const file = path.join(root, mcpConfigFile);
  const servers = { [marketplaceMcpServer]: marketplaceMcpEntry() };
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (text === undefined) {
    await writeFile(file, `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`);
    return { file: mcpConfigFile, state: 'created' };
  }
  const next = addJsonMembers(text, ['mcpServers'], servers);
  if (next === undefined)
    return {
      file: mcpConfigFile,
      state: 'kept',
      problem: `${mcpConfigFile} is not a JSON object with "mcpServers", so the marketplace's MCP server was not added. Add it by hand: "mcpServers": ${JSON.stringify(servers)}.`,
    };
  if (next === text) return { file: mcpConfigFile, state: 'kept' };
  await writeFile(file, next);
  return { file: mcpConfigFile, state: 'updated' };
}
