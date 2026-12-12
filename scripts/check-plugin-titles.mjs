#!/usr/bin/env node
// Every package that ships a plugin names it: `bitakit.title` in its package.json, in sentence case. Lists such as
// Settings › Plugins and quick search show the title; without one they showed the package name ("@bitakit/audit" –
// 23 packages until 2026-12-12). An app translates the title through plugins.<id>.name.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
// Names that keep their capitals inside a title.
const properNames = /\b(AI|API|BitaKit|Better Auth|Stripe|OpenRouter|OpenAI)\b/g;
const problems = [];
for (const entry of await readdir(path.join(root, 'packages'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const file = path.join('packages', entry.name, 'package.json');
  const manifest = JSON.parse(await readFile(path.join(root, file), 'utf8').catch(() => 'null'));
  const block = manifest?.bitakit;
  if (!block || !(block.plugin || block.id)) continue;
  const title = typeof block.title === 'string' ? block.title.trim() : '';
  if (!title) problems.push(`${file}: no bitakit.title; lists would show "${manifest.name}".`);
  else if (!/^[A-Z]/.test(title) || /\s[A-Z]/.test(title.replace(properNames, '')))
    problems.push(
      `${file}: bitakit.title "${title}" is not in sentence case ("Audit log", "AI assistant").`,
    );
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Every package that ships a plugin names it.');
