// Coerenza del rilascio: stessa versione ovunque, ogni modulo versionato e in precache.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { VERSION } from '../js/core.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('index.html');
const sw = read('sw.js');
const modules = readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js'));

test('stessa versione in core.js, sw.js, package.json e index.html', () => {
  assert.equal(JSON.parse(read('package.json')).version, VERSION);
  assert.match(sw, new RegExp(`const CACHE = 'biasplit-v${VERSION.replace(/\./g, '\\.')}'`));
  const tags = [...html.matchAll(/\?v=([0-9.]+)/g)].map((m) => m[1]);
  assert.ok(tags.length >= modules.length + 2, `segnaposto ?v= trovati: ${tags.length}`);
  for (const t of tags) assert.equal(t, VERSION);
});

test('import map: ogni modulo in js/ è rimappato sulla versione corrente', () => {
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  for (const m of modules) assert.equal(map[`./js/${m}`], `./js/${m}?v=${VERSION}`, m);
  assert.match(html, new RegExp(`<script type="module" src="js/app\\.js\\?v=${VERSION.replace(/\./g, '\\.')}">`));
  assert.match(html, new RegExp(`href="css/style\\.css\\?v=${VERSION.replace(/\./g, '\\.')}"`));
});

test('service worker: ogni modulo è nel precache', () => {
  for (const m of modules) assert.ok(sw.includes(`'./js/${m}'`), `${m} assente da SHELL`);
});
