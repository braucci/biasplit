/**
 * BiaSplit — interfaccia del modulo «Mosaico»
 * ------------------------------------------------------------
 * Controlli, anteprima dal vivo (copia ridotta della foto) e generazione
 * del file a piena risoluzione, con salvataggio e condivisione.
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { X_MAX_BYTES, formatBytes } from './core.js';
import { mosaicLayout, mosaicName } from './mosaic.js';
import { renderMosaic } from './mosaic-render.js';
import { canvasToBlob, releaseCanvas } from './render.js';
import {
  IS_TOUCH, fmtPct, status, statusClear, prepareOutputs, releaseOutputs,
  canShareFiles, shareFiles, downloadOutput,
} from './ui.js';

const PREVIEW_SIDE = 1100;
const DEBOUNCE_MS = 450;

/** Cursori: chiave nelle impostazioni, id dell'elemento, formato del valore. */
const SLIDERS = [
  ['gap', 'mzGap', (v) => fmtPct(v)],
  ['margin', 'mzMargin', (v) => fmtPct(v)],
  ['wear', 'mzWear', (v) => String(Math.round(v))],
  ['jitter', 'mzJitter', (v) => String(Math.round(v))],
  ['shadow', 'mzShadow', (v) => String(Math.round(v))],
  ['gloss', 'mzGloss', (v) => String(Math.round(v))],
  ['tone', 'mzTone', (v) => String(Math.round(v))],
];

/**
 * @param {{settings:object, save:()=>void, getPhoto:()=>({img,W,H,preview,name}|null)}} deps
 */
export function createMosaicModule({ settings, save, getPhoto }) {
  const $ = (id) => document.getElementById(id);
  const el = {
    root: $('mosaic'), canvas: $('mzCanvas'), img: $('mzImg'), note: $('mzNote'),
    rows: $('mzRows'), cols: $('mzCols'), bg: $('mzBg'), seed: $('mzSeed'), reseed: $('mzReseed'),
    maxSide: $('mzMaxSide'), fmt: $('mzFmt'), qField: $('mzQField'), q: $('mzQ'), qOut: $('mzQOut'),
    info: $('mzInfo'), warn: $('mzWarn'), press: $('mzPress'), share: $('mzShare'), dl: $('mzDl'),
  };
  let active = false, job = 0, timer = 0, out = null;

  /* ---------------- controlli */

  for (const [key, id] of SLIDERS) {
    $(id).addEventListener('input', (e) => { settings[key] = Number(e.target.value); sync(); update(); });
  }
  for (const [key, sel] of [['rows', el.rows], ['cols', el.cols]]) {
    for (let n = 1; n <= 6; n++) sel.add(new Option(String(n), String(n)));
    sel.addEventListener('change', () => { settings[key] = Number(sel.value); update(); });
  }
  el.bg.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (v) { settings.bg = v; sync(); update(); }
  });
  el.reseed.addEventListener('click', () => {
    settings.seed = 1 + Math.floor(Math.random() * 999999);
    sync();
    update();
  });
  el.maxSide.addEventListener('change', () => { settings.maxSide = Number(el.maxSide.value); update(false); });
  el.fmt.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (v) { settings.fmt = v; sync(); update(false); }
  });
  el.q.addEventListener('input', () => { settings.q = Number(el.q.value); sync(); update(false); });
  el.share.addEventListener('click', () => out && shareFiles(out.files));
  el.dl.addEventListener('click', () => downloadOutput(out, 0));

  function sync() {
    for (const [key, id, fmt] of SLIDERS) {
      $(id).value = settings[key];
      $(`${id}Out`).textContent = fmt(settings[key]);
    }
    el.rows.value = String(settings.rows);
    el.cols.value = String(settings.cols);
    for (const b of el.bg.children) b.setAttribute('aria-pressed', String(b.dataset.v === settings.bg));
    el.seed.textContent = `#${String(settings.seed).padStart(6, '0')}`;
    el.maxSide.value = String(settings.maxSide);
    for (const b of el.fmt.children) b.setAttribute('aria-pressed', String(b.dataset.v === settings.fmt));
    el.qField.hidden = settings.fmt !== 'jpeg';
    el.q.value = settings.q;
    el.qOut.textContent = String(settings.q);
  }

  /* ---------------- anteprima e generazione */

  function showPreview() {
    el.img.hidden = true;
    el.canvas.hidden = false;
  }

  function invalidate() {
    job++;
    releaseOutputs(out);
    out = null;
    el.img.removeAttribute('src');
    el.share.disabled = el.dl.disabled = true;
    el.warn.hidden = true;
  }

  /** @param {boolean} [geometry=true]  false se cambia solo il formato del file */
  function update(geometry = true) {
    save();
    const ph = getPhoto();
    if (!active || !ph) return;
    if (geometry) {
      try {
        drawPreview(ph);
      } catch (err) {
        status(err.message, 'err');
        return;
      }
    }
    showPreview();
    invalidate();
    try {
      const L = mosaicLayout(ph.W, ph.H, settings, settings.maxSide);
      el.info.textContent = `${L.width}×${L.height} px · …`;
    } catch { /* già segnalato dall'anteprima */ }
    clearTimeout(timer);
    timer = setTimeout(generate, DEBOUNCE_MS);
  }

  function drawPreview(ph) {
    const L = mosaicLayout(ph.W, ph.H, settings, PREVIEW_SIDE);
    const c = renderMosaic(ph.preview, ph.preview.width, ph.preview.height, L, settings);
    el.canvas.width = c.width;
    el.canvas.height = c.height;
    el.canvas.getContext('2d').drawImage(c, 0, 0);
    releaseCanvas(c);
    const deg = (L.thetaMax * 180 / Math.PI).toFixed(2).replace('.', ',');
    el.note.textContent = L.kappa < 0.95
      ? `Rotazione massima delle tessere ±${deg}°: limitata dalla fuga, per non farle sovrapporre.`
      : `Rotazione massima delle tessere ±${deg}°.`;
  }

  async function generate() {
    const my = job;
    const ph = getPhoto();
    if (!ph) return;
    const type = settings.fmt === 'png' ? 'image/png' : 'image/jpeg';
    status('Composizione del mosaico…', 'busy');
    // lascia al browser il tempo di mostrare il messaggio prima del lavoro sincrono
    await new Promise((r) => setTimeout(r, 30));
    if (my !== job) return;
    let canvas;
    try {
      const L = mosaicLayout(ph.W, ph.H, settings, settings.maxSide);
      canvas = renderMosaic(ph.img, ph.W, ph.H, L, settings);
      const blob = await canvasToBlob(canvas, type, settings.q / 100);
      if (my !== job) return;
      const name = mosaicName(ph.name, L.rows, L.cols, settings.fmt === 'png' ? 'png' : 'jpg');
      const file = new File([blob], name, { type, lastModified: Date.now() });
      const o = await prepareOutputs([file]);
      if (my !== job) { releaseOutputs(o); return; }
      out = o;
      el.img.src = o.src(0);
      el.img.hidden = false;
      el.canvas.hidden = true;
      el.info.textContent = `${L.width}×${L.height} px · ${formatBytes(blob.size)} · ${name}`;
      el.warn.hidden = blob.size <= X_MAX_BYTES;
      if (!el.warn.hidden) el.warn.textContent = 'Il file supera i 5 MB ammessi da X: scegli JPEG, riduci la qualità o il lato lungo.';
      el.share.hidden = !canShareFiles([file]);
      el.press.hidden = !IS_TOUCH;
      el.share.disabled = el.dl.disabled = false;
      statusClear();
    } catch (err) {
      if (my === job) status(err.message || 'Errore durante la composizione.', 'err');
    } finally {
      releaseCanvas(canvas);
    }
  }

  return {
    sync,
    activate(on) {
      active = on;
      el.root.hidden = !(on && getPhoto());
      if (on) update();
    },
    photoChanged() {
      invalidate();
      if (active) update();
    },
  };
}
