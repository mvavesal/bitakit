// Copies this package's system emails beside the built plugin (dist/contributions/system-emails),
// where @bitakit/email finds the emails a plugin package brings.
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('../src/contributions/system-emails', import.meta.url));
const to = fileURLToPath(new URL('../dist/contributions/system-emails', import.meta.url));
await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });
