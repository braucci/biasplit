/**
 * BiaSplit — rendering del modulo «Mosaico» su <canvas>
 * ------------------------------------------------------------
 * Ogni tessera è disegnata come un pezzo rigido (rotazione e traslazione
 * dell'impaginazione) composto, dal basso verso l'alto, da:
 *   1. ombra portata e supporto di carta (bordo esterno logoro);
 *   2. stampa della foto, ritagliata dal bordo interno più ruvido, con
 *      variazione tonale e alone scuro lungo il bordo;
 *   3. sfrangiatura: rilievo chiaro e fibre di carta;
 *   4. riflessi di resina (facoltativi).
 * Infine una grana uniforme su tutto il foglio.
 * Solo funzioni supportate anche da Safari iOS (niente ctx.filter).
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { edgeProfile, roundedRectSampler, mulberry32 } from './mosaic.js';
import { makeCanvas } from './render.js';

/** Colori del foglio di fondo. */
export const BACKGROUNDS = Object.freeze({
  avorio: '#efe9dc',
  bianco: '#f8f7f3',
  grigio: '#c9c4ba',
  nero: '#141414',
});

/** Colore del supporto di carta delle tessere. */
const PAPER = '#f3eee2';

/** Poligono chiuso: contorno nominale spostato verso l'interno di fn(u)·S. */
function edgePath(sampler, fn, S, N) {
  const p = new Path2D();
  for (let k = 0; k < N; k++) {
    const u = k / N;
    const q = sampler.sample(u);
    const d = fn(u) * S;
    const x = q.x + q.nx * d, y = q.y + q.ny * d;
    if (k) p.lineTo(x, y); else p.moveTo(x, y);
  }
  p.closePath();
  return p;
}

/**
 * Copia nella tessera la porzione di foto che le sta sotto (più un margine
 * `pad`), limitando il rettangolo sorgente ai bordi dell'immagine: Safari non
 * disegna nulla se il rettangolo sorgente esce dall'immagine.
 * (ox, oy) = posizione, nelle coordinate locali della tessera, dell'origine della foto.
 */
function drawSourceRegion(ctx, src, srcW, srcH, k, ox, oy, w, h, pad) {
  const sx0 = Math.max(0, (-pad - ox) / k);
  const sy0 = Math.max(0, (-pad - oy) / k);
  const sx1 = Math.min(srcW, (w + pad - ox) / k);
  const sy1 = Math.min(srcH, (h + pad - oy) / k);
  if (sx1 <= sx0 || sy1 <= sy0) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx0, sy0, sx1 - sx0, sy1 - sy0, ox + sx0 * k, oy + sy0 * k, (sx1 - sx0) * k, (sy1 - sy0) * k);
}

let grainTile = null;
/** Piastrella di rumore grigio 128×128 (deterministica), usata come motivo. */
function grain() {
  if (!grainTile) {
    grainTile = makeCanvas(128, 128);
    const g = grainTile.getContext('2d');
    const id = g.createImageData(128, 128);
    const r = mulberry32(777);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = (128 + (r() - 0.5) * 255) | 0;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }
  return grainTile;
}

/**
 * Disegna il mosaico e restituisce il canvas.
 *
 * @param {CanvasImageSource} src  foto (o sua copia ridotta per l'anteprima)
 * @param {number} srcW  larghezza di `src` in pixel
 * @param {number} srcH  altezza di `src` in pixel
 * @param {object} L     impaginazione da mosaicLayout()
 * @param {object} o     parametri (wear, shadow, gloss, tone 0–100; bg)
 */
export function renderMosaic(src, srcW, srcH, L, o) {
  const canvas = makeCanvas(L.width, L.height);
  const ctx = canvas.getContext('2d');
  const dark = o.bg === 'nero';
  ctx.fillStyle = BACKGROUNDS[o.bg] || BACKGROUNDS.avorio;
  ctx.fillRect(0, 0, L.width, L.height);

  const k = L.grid.w / srcW;                  // pixel d'uscita per pixel sorgente
  const wear = o.wear / 100, shadow = o.shadow / 100, gloss = o.gloss / 100, tone = o.tone / 100;

  for (const t of L.tiles) {
    const S = Math.min(t.w, t.h);
    const lw = (f) => Math.max(0.5, S * f);
    const prof = edgeProfile(t.seed, o.wear);
    const smp = roundedRectSampler(t.w, t.h, prof.cornerR.map((r) => r * S));
    const N = Math.max(240, Math.min(5000, Math.round(smp.perimeter / 1.2)));
    const outer = edgePath(smp, prof.outer, S, N);
    const inner = edgePath(smp, prof.inner, S, N);
    const rand = mulberry32(t.seed ^ 0x51ed27);

    ctx.save();
    ctx.translate(t.x + t.w / 2 + t.dx, t.y + t.h / 2 + t.dy);
    ctx.rotate(t.theta);
    ctx.translate(-t.w / 2, -t.h / 2);

    // 1. ombra portata e supporto di carta
    ctx.save();
    if (shadow > 0) {
      ctx.shadowColor = `rgba(0,0,0,${((dark ? 0.6 : 0.2) + 0.25 * shadow).toFixed(3)})`;
      ctx.shadowBlur = S * (0.004 + 0.03 * shadow);
      ctx.shadowOffsetX = S * 0.003 * shadow;
      ctx.shadowOffsetY = S * 0.008 * shadow;
    }
    ctx.fillStyle = PAPER;
    ctx.fill(outer);
    ctx.restore();

    // 2. stampa della foto entro il bordo interno logoro
    ctx.save();
    ctx.clip(inner);
    drawSourceRegion(ctx, src, srcW, srcH, k, L.grid.x - t.x, L.grid.y - t.y, t.w, t.h, S * 0.05);
    const tv = t.tone * tone * 0.14;
    if (Math.abs(tv) > 1e-3) {
      ctx.fillStyle = tv > 0 ? `rgba(255,246,228,${tv.toFixed(3)})` : `rgba(28,16,4,${(-tv).toFixed(3)})`;
      ctx.fillRect(0, 0, t.w, t.h);
    }
    ctx.strokeStyle = `rgba(30,18,6,${(0.18 + 0.25 * wear).toFixed(3)})`;
    ctx.lineWidth = lw(0.004 + 0.008 * wear);
    ctx.stroke(inner);                          // metà interna del tratto: alone scuro
    ctx.restore();

    // 3. sfrangiatura: rilievo chiaro e fibre
    ctx.strokeStyle = 'rgba(250,246,236,0.55)';
    ctx.lineWidth = lw(0.0016);
    ctx.stroke(inner);
    ctx.lineCap = 'round';
    const nFib = Math.round((150 + 650 * wear) * Math.min(1.6, smp.perimeter / (4 * S)));
    for (let f = 0; f < nFib; f++) {
      const u = rand();
      const q = smp.sample(u);
      const di = prof.inner(u) * S, dout = prof.outer(u) * S;
      const inward = rand() < 0.55;
      const d0 = di + (rand() - 0.5) * lw(0.002);
      const len = S * (0.002 + 0.012 * rand() * (0.3 + wear));
      const ang = (rand() - 0.5) * 1.2;
      const sgn = inward ? 1 : -1;
      const tx = -q.ny, ty = q.nx;              // tangente
      const vx = sgn * (q.nx * Math.cos(ang) + tx * Math.sin(ang));
      const vy = sgn * (q.ny * Math.cos(ang) + ty * Math.sin(ang));
      const l = inward ? len : Math.min(0.5 * len, Math.max(0, d0 - dout)); // mai oltre la carta
      const x0 = q.x + q.nx * d0, y0 = q.y + q.ny * d0;
      ctx.strokeStyle = inward
        ? `rgba(248,243,230,${(0.35 + 0.5 * rand()).toFixed(3)})`   // graffio chiaro nella stampa
        : `rgba(40,30,20,${(0.06 + 0.12 * rand()).toFixed(3)})`;    // inchiostro sbavato sulla carta
      ctx.lineWidth = lw(0.0006 + 0.0012 * rand());
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + vx * l, y0 + vy * l);
      ctx.stroke();
    }
    // residui di stampa rimasti sulla fascia di carta
    const nRes = Math.round((40 + 140 * wear) * Math.min(1.6, smp.perimeter / (4 * S)));
    for (let f = 0; f < nRes; f++) {
      const u = rand();
      const q = smp.sample(u);
      const dO = prof.outer(u) * S, dI = prof.inner(u) * S;
      const d = dO + (dI - dO) * (0.25 + 0.75 * rand());
      ctx.fillStyle = `rgba(25,20,15,${(0.2 + 0.4 * rand()).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(q.x + q.nx * d, q.y + q.ny * d, lw(0.0006 + 0.0025 * rand() * rand()), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(70,52,34,0.35)';
    ctx.lineWidth = lw(0.0012);
    ctx.stroke(outer);

    // 4. riflessi di resina
    if (gloss > 0) {
      ctx.save();
      ctx.clip(outer);
      ctx.globalCompositeOperation = 'screen';
      const nG = 1 + Math.floor(rand() * 2);
      for (let g = 0; g < nG; g++) {
        const gx = t.w * (0.15 + 0.7 * rand()), gy = t.h * (0.15 + 0.7 * rand());
        const gr = S * (0.12 + 0.3 * rand());
        const a = 0.28 * gloss * (0.5 + 0.5 * rand());
        const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        rg.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        rg.addColorStop(0.4, `rgba(255,255,255,${(a * 0.35).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, t.w, t.h);
      }
      const p0 = 0.2 + 0.5 * rand();
      const lg = ctx.createLinearGradient(0, 0, t.w, t.h);
      lg.addColorStop(Math.max(0, p0 - 0.08), 'rgba(255,255,255,0)');
      lg.addColorStop(p0, `rgba(255,255,255,${(0.1 * gloss).toFixed(3)})`);
      lg.addColorStop(Math.min(1, p0 + 0.08), 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, t.w, t.h);
      ctx.restore();
    }
    ctx.restore();
  }

  // 5. grana uniforme (scala proporzionale al foglio: anteprima ≈ file finale)
  const sc = Math.max(1, L.width / 1600);
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.globalCompositeOperation = 'overlay';
  ctx.scale(sc, sc);
  ctx.fillStyle = ctx.createPattern(grain(), 'repeat');
  ctx.fillRect(0, 0, L.width / sc + 1, L.height / sc + 1);
  ctx.restore();

  return canvas;
}
