// Test del motore geometrico — eseguire con: npm test  (oppure node --test test/)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cropRect, splitRects, outputSize, downscaleSteps, outputNames, formatBytes,
  plan, checkInvariants, ASPECTS, X_MAX_SIDE, IOS_CANVAS_MAX_AREA,
} from '../js/core.js';

// Generatore pseudo-casuale riproducibile (mulberry32)
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('caso reale: 1086×1448, metà esatte 543×1448', () => {
  const p = plan(1086, 1448);
  assert.deepEqual(p.left, { x: 0, y: 0, w: 543, h: 1448 });
  assert.deepEqual(p.right, { x: 543, y: 0, w: 543, h: 1448 });
  assert.equal(p.strip, 0);
  assert.equal(p.out.scale, 1);
});

test('larghezza dispari senza fessura: si perde al più una colonna', () => {
  const { left, right, strip } = splitRects({ x: 0, y: 0, w: 1001, h: 10 }, 0);
  assert.equal(left.w, 500);
  assert.equal(strip, 1);
  assert.equal(right.x, 501);
});

test('compensazione fessura: w_s ≈ ρ·h', () => {
  const crop = { x: 0, y: 0, w: 4032, h: 3024 };
  const rho = 0.027;
  const { left, strip } = splitRects(crop, rho);
  assert.ok(Math.abs(strip - rho * left.w) <= 2, `fascia ${strip} vs ${rho * left.w}`);
  assert.equal(2 * left.w + strip, crop.w);
});

test('ritaglio 16:9 su foto 4:3 orizzontale: taglio verticale centrato', () => {
  const c = cropRect(4032, 3024, 16 / 9, 0.5);
  assert.equal(c.axis, 'y');
  assert.equal(c.w, 4032);
  assert.equal(c.h, 2268);
  assert.equal(c.y, 378);
});

test('ritaglio 2:1 su foto verticale, posizione estrema', () => {
  const c0 = cropRect(3024, 4032, 2, 0);
  const c1 = cropRect(3024, 4032, 2, 1);
  assert.equal(c0.y, 0);
  assert.equal(c1.y + c1.h, 4032);
});

test('limiti di uscita: lato lungo X e area canvas iOS', () => {
  // metà di una foto da 48 MP (8064×6048)
  const o = outputSize(4032, 6048);
  assert.ok(Math.max(o.w, o.h) <= X_MAX_SIDE);
  assert.ok(o.w * o.h <= IOS_CANVAS_MAX_AREA);
  // nessun ingrandimento
  assert.deepEqual(outputSize(500, 400), { w: 500, h: 400, scale: 1 });
});

test('catena di riduzione: fattore ≤ 2 per passo, termina sul bersaglio', () => {
  const steps = downscaleSteps(6048, 4032, 1600, 1066);
  const last = steps.at(-1);
  assert.deepEqual(last, { w: 1600, h: 1066 });
  assert.ok(6048 / steps[0].w <= 2 + 1e-9);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i - 1].w / steps[i].w <= 2);
});

test('immagini degeneri: errore esplicito, non risultati silenziosamente errati', () => {
  assert.throws(() => splitRects({ x: 0, y: 0, w: 1, h: 100 }, 0), RangeError);
  assert.throws(() => cropRect(0, 100, null), RangeError);
});

test('nomi dei file', () => {
  assert.deepEqual(outputNames('IMG_0739 VSCO.jpeg', 'jpg'), ['IMG_0739_VSCO_1_sx.jpg', 'IMG_0739_VSCO_2_dx.jpg']);
  assert.deepEqual(outputNames('', 'png'), ['panorama_1_sx.png', 'panorama_2_dx.png']);
  assert.deepEqual(outputNames('Caffè à Napoli.png', 'png'), ['Caffe_a_Napoli_1_sx.png', 'Caffe_a_Napoli_2_dx.png']);
});

test('formato pesi', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1,50 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5,00 MB');
});

test('proprietà: 20 000 configurazioni casuali rispettano gli invarianti', () => {
  const r = rng(20261128);
  const ratios = Object.values(ASPECTS);
  for (let i = 0; i < 20000; i++) {
    const W = 16 + Math.floor(r() * 12000);
    const H = 16 + Math.floor(r() * 12000);
    const ratio = ratios[Math.floor(r() * ratios.length)];
    const t = r();
    const rho = r() * 0.06;
    const maxSide = [4096, 3072, 2048, 1600][Math.floor(r() * 4)];
    const p = plan(W, H, { ratio, t, rho, maxSide });
    assert.ok(checkInvariants(p));
    assert.ok(Math.max(p.out.w, p.out.h) <= maxSide);
    // il rapporto d'aspetto della metà è conservato entro l'arrotondamento
    const a0 = p.left.w / p.left.h, a1 = p.out.w / p.out.h;
    assert.ok(Math.abs(a0 - a1) / a0 < 2 / Math.min(p.out.w, p.out.h) + 1e-9, `aspetto ${a0} → ${a1}`);
  }
});
