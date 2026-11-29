// Test del motore del mosaico — eseguire con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mosaicLayout, checkMosaicLayout, edgeProfile, roundedRectSampler, makeFbm,
  mulberry32, mosaicName, MOSAIC_DEFAULTS,
} from '../js/mosaic.js';
import { IOS_CANVAS_MAX_AREA } from '../js/core.js';

test('impaginazione 3×3 di una foto 3:4: 9 tessere, griglia con la proporzione della foto', () => {
  const L = mosaicLayout(3024, 4032, {}, 4096);
  assert.equal(L.tiles.length, 9);
  assert.ok(Math.abs(L.grid.h / L.grid.w - 4032 / 3024) < 1e-12);
  assert.ok(Math.max(L.width, L.height) <= 4096);
  assert.ok(L.width * L.height <= IOS_CANVAS_MAX_AREA);
  assert.ok(checkMosaicLayout(L));
});

test('nessun ingrandimento: foto piccola → mosaico non più largo della foto', () => {
  const L = mosaicLayout(600, 400, {}, 4096);
  assert.ok(L.grid.w <= 600 + 1e-9);
});

test('determinismo: stesso seme, stessa impaginazione; seme diverso, impaginazione diversa', () => {
  const a = mosaicLayout(4000, 3000, { seed: 42 });
  const b = mosaicLayout(4000, 3000, { seed: 42 });
  const c = mosaicLayout(4000, 3000, { seed: 43 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.tiles.map((t) => t.theta), c.tiles.map((t) => t.theta));
});

test('fattore κ: con fuga stretta la rotazione effettiva si riduce', () => {
  const wide = mosaicLayout(4000, 3000, { gap: 6, jitter: 100 });
  const tight = mosaicLayout(4000, 3000, { gap: 0.5, jitter: 100 });
  assert.equal(wide.kappa, 1);
  assert.ok(tight.kappa < 1);
  assert.ok(tight.thetaMax < wide.thetaMax);
});

test('fuga eccessiva: errore esplicito', () => {
  assert.throws(() => mosaicLayout(10000, 100, { cols: 1, rows: 8, gap: 20 }), /Fuga/);
});

test('proprietà: 3000 configurazioni casuali senza sovrapposizioni né uscite dal foglio', () => {
  const r = mulberry32(20261129);
  let valid = 0;
  for (let n = 0; n < 3000; n++) {
    const W = 200 + Math.floor(r() * 9000), H = 200 + Math.floor(r() * 9000);
    let L;
    try {
      L = mosaicLayout(W, H, {
      rows: 1 + Math.floor(r() * 6), cols: 1 + Math.floor(r() * 6),
      gap: r() * 8, margin: r() * 10, jitter: r() * 100, seed: Math.floor(r() * 1e9),
      }, [4096, 2048, 1100][n % 3]);
    } catch (e) {
      assert.match(e.message, /Fuga/); // solo griglie fisicamente impossibili (tessere di altezza ≤ 0)
      continue;
    }
    valid++;
    assert.ok(checkMosaicLayout(L));
    assert.ok(L.width * L.height <= IOS_CANVAS_MAX_AREA);
  }
  assert.ok(valid > 2700, `configurazioni valide: ${valid}`);
});

test('profilo di bordo: 0 ≤ esterno < interno, entro i massimi dichiarati', () => {
  for (const wear of [0, 30, 55, 100]) {
    for (let s = 1; s <= 25; s++) {
      const p = edgeProfile(s * 7919, wear);
      for (let k = 0; k < 2000; k++) {
        const u = k / 2000, o = p.outer(u), i = p.inner(u);
        assert.ok(o >= 0 && o <= p.aO + 1e-12, `esterno ${o}`);
        assert.ok(i > o, `interno ${i} ≤ esterno ${o}`);
        assert.ok(i <= p.maxInner + 1e-12);
      }
    }
  }
});

test('profilo di bordo: chiuso e continuo attraverso u = 0 ≡ 1', () => {
  const p = edgeProfile(123, 80);
  for (const f of [p.outer, p.inner]) {
    assert.ok(Math.abs(f(1 - 1e-9) - f(0)) < 1e-6);
    assert.equal(f(1), f(0));
  }
  const fbm = makeFbm(mulberry32(5), 16, 5);
  let max = 0;
  for (let k = 0; k < 1e4; k++) max = Math.max(max, Math.abs(fbm(k / 1e4)));
  assert.ok(max <= 1);
});

test('perimetro arrotondato: punti sul contorno, normali unitarie e interne', () => {
  const w = 300, h = 200, R = [10, 0, 25, 5];
  const { sample, perimeter } = roundedRectSampler(w, h, R);
  const expected = 2 * (w + h) - 2 * R.reduce((a, b) => a + b) + (Math.PI / 2) * R.reduce((a, b) => a + b);
  assert.ok(Math.abs(perimeter - expected) < 1e-9);
  for (let k = 0; k < 4000; k++) {
    const p = sample(k / 4000);
    assert.ok(Math.abs(Math.hypot(p.nx, p.ny) - 1) < 1e-12);
    assert.ok(p.x >= -1e-9 && p.x <= w + 1e-9 && p.y >= -1e-9 && p.y <= h + 1e-9);
    // un piccolo passo lungo la normale porta all'interno
    const qx = p.x + p.nx, qy = p.y + p.ny;
    assert.ok(qx > 0 && qx < w && qy > 0 && qy < h, `normale non interna in u=${k / 4000}`);
  }
  const a = sample(0), b = sample(1 - 1e-12);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
});

test('nome del file', () => {
  assert.equal(mosaicName('IMG_3009.jpeg', 3, 3, 'jpg'), 'IMG_3009_mosaico_3x3.jpg');
  assert.equal(mosaicName('', 2, 4, 'png'), 'foto_mosaico_2x4.png');
  assert.equal(MOSAIC_DEFAULTS.rows, 3);
});
