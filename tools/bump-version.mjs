#!/usr/bin/env node
// Aggiorna la versione in tutti i punti in cui compare.
// Uso: npm run bump -- 1.3.0   (oppure: node tools/bump-version.mjs 1.3.0)
// © 2026 B. Raucci — MIT
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) {
  console.error('Uso: npm run bump -- <maggiore.minore.correzione>');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const edits = [
  ['js/core.js', /export const VERSION = '[^']+'/, `export const VERSION = '${v}'`],
  ['sw.js', /const CACHE = 'biasplit-v[^']+'/, `const CACHE = 'biasplit-v${v}'`],
  ['package.json', /"version": "[^"]+"/, `"version": "${v}"`],
  ['index.html', /\?v=[0-9.]+/g, `?v=${v}`],
  ['README-progetto.md', /Versione \d+\.\d+\.\d+ ·/, `Versione ${v} ·`],
];
for (const [file, re, rep] of edits) {
  const p = join(root, file);
  const s = readFileSync(p, 'utf8');
  const n = (s.match(re.global ? re : new RegExp(re.source)) || []).length;
  if (!n) { console.error(`✗ ${file}: segnaposto non trovato`); process.exit(1); }
  writeFileSync(p, s.replace(re, rep));
  console.log(`✓ ${file}: ${n} occorrenz${n === 1 ? 'a' : 'e'} → ${v}`);
}
console.log('Ricorda di aggiungere la voce in CHANGELOG.md.');
