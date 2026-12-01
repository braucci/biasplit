/**
 * BiaSplit — interfaccia principale
 * ------------------------------------------------------------
 * Caricamento della foto (condiviso), schede dei moduli e modulo
 * «Panorama per X» (dittico, trittico, quattro parti). Il modulo «Mosaico» è in mosaic-ui.js.
 * Nessun dato lascia il dispositivo.
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { VERSION, ASPECTS, X_MAX_BYTES, PART_LABELS, plan as makePlan, outputNames, formatBytes } from './core.js';
import { loadImage, renderParts, makePreview, releaseCanvas } from './render.js';
import { MOSAIC_DEFAULTS } from './mosaic.js';
import { BACKGROUNDS } from './mosaic-render.js';
import { createMosaicModule } from './mosaic-ui.js';
import {
  IS_TOUCH, fmtPct, status, statusClear, prepareOutputs, releaseOutputs,
  canShareFiles, shareFiles, downloadOutput, diagnostics,
} from './ui.js';

/** Fessura simulata nell'anteprima: ≈ 2 % (misurata su X per iPad: 8 px su 421 px). */
const X_GAP_RHO = 0.02;
const PREVIEW_MAX = 1400;
const DEBOUNCE_MS = 350;
const STORE_KEY = 'biasplit:settings';
const MAX_SIDES = [4096, 3072, 2048, 1600];

const $ = (id) => document.getElementById(id);
const el = {
  tabs: $('tabs'), drop: $('drop'), file: $('file'), pickLabel: $('pickLabel'), meta: $('meta'), work: $('work'),
  src: $('srcCanvas'), aspects: $('aspects'), posField: $('posField'), pos: $('pos'), posOut: $('posOut'),
  rho: $('rho'), rhoOut: $('rhoOut'), maxSide: $('maxSide'), fmt: $('fmt'), qField: $('qField'),
  q: $('q'), qOut: $('qOut'), xgrid: $('xgrid'), parts: $('parts'), gridNote: $('gridNote'),
  outgrid: $('outgrid'), dlParts: $('dlParts'), dlAll: $('dlAll'), tip: $('tip'),
  warn: $('warn'), share: $('share'), pressHint: $('pressHint'), ver: $('ver'),
};

/** Elementi creati per il numero di parti corrente (anteprime, miniature, pulsanti). */
const slots = { n: 0, canvases: [], imgs: [], infos: [], buttons: [] };

const state = {
  mod: 'split',
  name: '', img: null, imgUrl: null, W: 0, H: 0,
  preview: null, k: 1,
  settings: {
    parts: 2, aspect: 'originale', t: 0.5, rho: 0, maxSide: 4096, fmt: 'jpeg', q: 92,
    mz: { ...MOSAIC_DEFAULTS, seed: 1 + Math.floor(Math.random() * 999999), bg: 'avorio', maxSide: 4096, fmt: 'jpeg', q: 92 },
  },
  plan: null, out: null, job: 0, timer: 0,
};

/* ------------------------------------------------------------ impostazioni */

const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (!s || typeof s !== 'object') return;
    const d = state.settings;
    if (s.mod === 'split' || s.mod === 'mosaic') state.mod = s.mod;
    if ([2, 3, 4].includes(s.parts)) d.parts = s.parts;
    if (s.aspect in ASPECTS) d.aspect = s.aspect;
    d.rho = num(s.rho, 0, 6) ?? d.rho;
    if (MAX_SIDES.includes(s.maxSide)) d.maxSide = s.maxSide;
    if (s.fmt === 'jpeg' || s.fmt === 'png') d.fmt = s.fmt;
    d.q = num(s.q, 70, 100) ?? d.q;
    const m = s.mz;
    if (m && typeof m === 'object') {
      const z = d.mz;
      z.rows = num(m.rows, 1, 6) ?? z.rows;
      z.cols = num(m.cols, 1, 6) ?? z.cols;
      z.gap = num(m.gap, 0, 8) ?? z.gap;
      z.margin = num(m.margin, 0, 10) ?? z.margin;
      for (const key of ['wear', 'jitter', 'shadow', 'gloss', 'tone']) z[key] = num(m[key], 0, 100) ?? z[key];
      z.seed = num(m.seed, 1, 999999) ?? z.seed;
      if (m.bg in BACKGROUNDS) z.bg = m.bg;
      if (MAX_SIDES.includes(m.maxSide)) z.maxSide = m.maxSide;
      if (m.fmt === 'jpeg' || m.fmt === 'png') z.fmt = m.fmt;
      z.q = num(m.q, 70, 100) ?? z.q;
    }
  } catch { /* archiviazione non disponibile: si usano i valori predefiniti */ }
}

function saveSettings() {
  try {
    const { parts, aspect, rho, maxSide, fmt, q, mz } = state.settings;
    localStorage.setItem(STORE_KEY, JSON.stringify({ mod: state.mod, parts, aspect, rho, maxSide, fmt, q, mz }));
  } catch { /* nessuna persistenza: non è un errore */ }
}

/* ------------------------------------------------------------ modulo Mosaico */

const mosaic = createMosaicModule({
  settings: state.settings.mz,
  save: saveSettings,
  getPhoto: () => (state.img ? { img: state.img, W: state.W, H: state.H, preview: state.preview, name: state.name } : null),
});

/* ------------------------------------------------------------ schede */

function applyMode() {
  for (const b of el.tabs.querySelectorAll('[role="tab"]')) {
    b.setAttribute('aria-selected', String(b.dataset.mod === state.mod));
  }
  el.work.hidden = !(state.img && state.mod === 'split');
  mosaic.activate(state.mod === 'mosaic');
  if (state.mod === 'split') changed();
  saveSettings();
}

/* ------------------------------------------------------------ controlli del panorama */

function buildControls() {
  el.tabs.addEventListener('click', (e) => {
    const m = e.target.closest('[role="tab"]')?.dataset.mod;
    if (m && m !== state.mod) { state.mod = m; applyMode(); }
  });

  for (const key of Object.keys(ASPECTS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('role', 'radio');
    b.dataset.v = key;
    b.textContent = key === 'originale' ? 'Originale' : key;
    b.addEventListener('click', () => { state.settings.aspect = key; syncControls(); changed(); });
    el.aspects.append(b);
  }
  el.pos.addEventListener('input', () => { state.settings.t = el.pos.value / 100; syncControls(); changed(); });
  el.rho.addEventListener('input', () => { state.settings.rho = Number(el.rho.value); syncControls(); changed(); });
  el.maxSide.addEventListener('change', () => { state.settings.maxSide = Number(el.maxSide.value); changed(); });
  el.q.addEventListener('input', () => { state.settings.q = Number(el.q.value); syncControls(); changed(false); });
  el.fmt.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v) return;
    state.settings.fmt = v;
    syncControls();
    changed(false);
  });
  el.parts.addEventListener('click', (e) => {
    const v = Number(e.target.closest('button')?.dataset.v);
    if (!v || v === state.settings.parts) return;
    state.settings.parts = v;
    syncControls();
    changed();
  });

  el.file.addEventListener('change', () => { if (el.file.files[0]) openFile(el.file.files[0]); el.file.value = ''; });
  el.share.addEventListener('click', () => state.out && shareFiles(state.out.files));
  el.dlAll.addEventListener('click', () => {
    const out = state.out;
    out?.files.forEach((_, i) => setTimeout(() => downloadOutput(out, i), i * 450));
  });

  // Trascina e rilascia
  ['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => {
    e.preventDefault(); el.drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach((t) => document.addEventListener(t, (e) => {
    e.preventDefault();
    if (t === 'drop' || e.relatedTarget === null) el.drop.classList.remove('over');
  }));
  document.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/') || /\.hei[cf]$/i.test(x.name));
    if (f) openFile(f);
  });

  // Incolla dagli appunti
  window.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) openFile(item.getAsFile());
  });

  let rz = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(layoutX); });
}

function syncControls() {
  const s = state.settings;
  for (const b of el.parts.children) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === s.parts));
  for (const b of el.aspects.children) b.setAttribute('aria-checked', String(b.dataset.v === s.aspect));
  el.pos.value = Math.round(s.t * 100);
  el.posOut.textContent = `${Math.round(s.t * 100)} %`;
  el.rho.value = s.rho;
  el.rhoOut.textContent = fmtPct(s.rho);
  el.maxSide.value = String(s.maxSide);
  for (const b of el.fmt.children) b.setAttribute('aria-pressed', String(b.dataset.v === s.fmt));
  el.qField.hidden = s.fmt !== 'jpeg';
  el.q.value = s.q;
  el.qOut.textContent = String(s.q);
}

/** Crea anteprime, miniature e pulsanti per n parti (solo se n è cambiato). */
function buildSlots(n) {
  if (slots.n === n) return;
  const labels = PART_LABELS[n];
  slots.n = n;
  slots.canvases = labels.map((l, i) => {
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-label', `Parte ${i + 1}, ${l}`);
    return cv;
  });
  el.xgrid.replaceChildren(...slots.canvases);
  slots.imgs = [];
  slots.infos = [];
  el.outgrid.replaceChildren(...labels.map((l, i) => {
    const fig = document.createElement('figure');
    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    const img = Object.assign(document.createElement('img'), { id: `img${i + 1}`, alt: `Parte ${i + 1}, ${l}` });
    thumb.append(img);
    const cap = document.createElement('figcaption');
    cap.className = 'mono';
    const b = document.createElement('b');
    b.textContent = `${i + 1} · ${l}`;
    const info = Object.assign(document.createElement('span'), { id: `o${i + 1}`, textContent: '—' });
    cap.append(b, info);
    fig.append(thumb, cap);
    slots.imgs.push(img);
    slots.infos.push(info);
    return fig;
  }));
  slots.buttons = labels.map((l, i) => {
    const btn = Object.assign(document.createElement('button'), {
      type: 'button', className: 'btn', id: `dl${i + 1}`, disabled: true, textContent: `↓ ${i + 1} · ${n === 4 ? l.replace('centro-', 'c-') : l}`,
    });
    btn.addEventListener('click', () => downloadOutput(state.out, i));
    return btn;
  });
  el.dlParts.replaceChildren(...slots.buttons);
  for (const node of [el.xgrid, el.outgrid, el.dlParts]) {
    node.style.setProperty('--n', String(n));
    node.dataset.n = String(n);
  }
  el.dlAll.textContent = n === 2 ? '↓ Scarica entrambe' : `↓ Scarica tutte e ${n}`;
  el.tip.innerHTML = `Su X seleziona le immagini <b>in ordine</b>: ${labels.map((l, i) => `${i + 1} (${l})`).join(', ')}.`;
  el.gridNote.hidden = n === 2;
}

/* ------------------------------------------------------------ caricamento */

async function openFile(file) {
  if (!file) return;
  status('Lettura della foto…', 'busy');
  try {
    const { img, url, width, height } = await loadImage(file);
    if (state.imgUrl) URL.revokeObjectURL(state.imgUrl);
    if (state.preview) releaseCanvas(state.preview);
    Object.assign(state, { name: file.name || 'foto', img, imgUrl: url, W: width, H: height });
    const pv = makePreview(img, width, height, PREVIEW_MAX);
    state.preview = pv.canvas;
    state.k = pv.k;

    el.meta.hidden = false;
    el.meta.textContent = `${state.name} · ${width}×${height} px · ${(width * height / 1e6).toFixed(1).replace('.', ',')} MP`;
    el.drop.classList.add('loaded');
    el.pickLabel.textContent = 'Cambia foto';
    statusClear();
    mosaic.photoChanged();
    applyMode();
  } catch (err) {
    status(err.message || 'Impossibile aprire il file.', 'err');
  }
}

/* ------------------------------------------------------------ panorama: aggiornamento */

/** Ricalcola il piano e le anteprime; pianifica la generazione dei file. */
function changed(geometry = true) {
  saveSettings();
  if (!state.img || state.mod !== 'split') return;
  if (geometry) {
    const s = state.settings;
    try {
      state.plan = makePlan(state.W, state.H, {
        ratio: ASPECTS[s.aspect], t: s.t, rho: s.rho / 100, maxSide: s.maxSide, n: s.parts,
      });
    } catch (err) {
      status(err.message, 'err');
      return;
    }
    el.posField.classList.toggle('off', !state.plan.crop.axis);
    buildSlots(state.plan.n);
    drawSource();
    drawX();
  }
  invalidateOutputs();
  clearTimeout(state.timer);
  state.timer = setTimeout(generate, DEBOUNCE_MS);
}

function drawSource() {
  const { crop, parts, strips } = state.plan;
  const pv = state.preview, k = state.k;
  const c = el.src;
  c.width = pv.width;
  c.height = pv.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(pv, 0, 0);

  const S = (r) => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k });
  const cr = S(crop);
  const lw = Math.max(1.5, pv.width / 380);

  // zona fuori ritaglio (regola pari-dispari)
  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 19, 0.72)';
  ctx.beginPath();
  ctx.rect(0, 0, pv.width, pv.height);
  ctx.rect(cr.x, cr.y, cr.w, cr.h);
  ctx.fill('evenodd');
  ctx.restore();

  // fasce eliminate, tratteggio obliquo
  strips.forEach((strip, j) => {
    if (strip <= 0) return;
    const sx = (parts[j].x + parts[j].w) * k, sw = strip * k;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, cr.y, sw, cr.h);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 138, 138, 0.28)';
    ctx.fillRect(sx, cr.y, sw, cr.h);
    ctx.strokeStyle = 'rgba(255, 138, 138, 0.9)';
    ctx.lineWidth = Math.max(1, lw * 0.6);
    const step = Math.max(6, lw * 4);
    for (let d = -cr.h; d < sw + cr.h; d += step) {
      ctx.beginPath();
      ctx.moveTo(sx + d, cr.y);
      ctx.lineTo(sx + d + cr.h, cr.y + cr.h);
      ctx.stroke();
    }
    ctx.restore();
  });

  // bordo del ritaglio
  if (crop.axis) {
    ctx.strokeStyle = 'rgba(79, 216, 255, 0.9)';
    ctx.lineWidth = lw;
    ctx.strokeRect(cr.x + lw / 2, cr.y + lw / 2, cr.w - lw, cr.h - lw);
  }

  // linee di taglio
  ctx.save();
  ctx.strokeStyle = '#ffb547';
  ctx.lineWidth = lw;
  ctx.setLineDash([lw * 5, lw * 3]);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = lw * 2;
  const cuts = new Set();
  strips.forEach((_, j) => { cuts.add((parts[j].x + parts[j].w) * k); cuts.add(parts[j + 1].x * k); });
  for (const x of cuts) {
    ctx.beginPath();
    ctx.moveTo(x, cr.y);
    ctx.lineTo(x, cr.y + cr.h);
    ctx.stroke();
  }
  ctx.restore();

  // etichette 1 … n
  const fs = Math.max(12, Math.min(pv.width / 28, (parts[0].w * k) / 3));
  ctx.font = `600 ${fs}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'top';
  const label = (txt, x) => {
    const pad = fs * 0.35, w = ctx.measureText(txt).width + pad * 2;
    ctx.fillStyle = 'rgba(10, 14, 19, 0.8)';
    ctx.fillRect(x, cr.y + fs * 0.5, w, fs + pad * 1.4);
    ctx.fillStyle = '#4fd8ff';
    ctx.fillText(txt, x + pad, cr.y + fs * 0.5 + pad * 0.8);
  };
  parts.forEach((r, i) => label(String(i + 1), r.x * k + fs * 0.5));
}

function drawX() {
  const { parts } = state.plan;
  const k = state.k;
  const w = Math.max(1, Math.round(parts[0].w * k));
  const h = Math.max(1, Math.round(parts[0].h * k));
  parts.forEach((r, i) => {
    const cv = slots.canvases[i];
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.preview, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, w, h);
  });
  layoutX();
}

/** Limita l'altezza dell'anteprima affiancata a circa metà schermo. */
function layoutX() {
  if (!state.plan || el.work.hidden) return;
  const { parts, n } = state.plan;
  const totalRatio = (n + (n - 1) * X_GAP_RHO) * (parts[0].w / parts[0].h);
  const maxH = Math.min(window.innerHeight * 0.55, 620);
  const avail = el.xgrid.parentElement.clientWidth - 28;
  el.xgrid.style.width = `${Math.max(120, Math.min(avail, maxH * totalRatio))}px`;
  el.xgrid.style.columnGap = `${(X_GAP_RHO / (n + (n - 1) * X_GAP_RHO)) * 100}%`;
}

/* ------------------------------------------------------------ panorama: generazione */

function invalidateOutputs() {
  state.job++;
  slots.imgs.forEach((img) => img.removeAttribute('src'));
  releaseOutputs(state.out);
  state.out = null;
  for (const b of [el.share, el.dlAll, ...slots.buttons]) b.disabled = true;
  if (state.plan) {
    const o = state.plan.out;
    slots.infos.forEach((info) => { info.textContent = `${o.w}×${o.h} px · …`; });
  }
}

async function generate() {
  const job = state.job;
  const p = state.plan;
  const s = state.settings;
  const type = s.fmt === 'png' ? 'image/png' : 'image/jpeg';
  status('Elaborazione…', 'busy');
  try {
    const blobs = await renderParts(state.img, p, { type, quality: s.q / 100 });
    if (job !== state.job) return; // superato da una modifica successiva
    const names = outputNames(state.name, s.fmt === 'png' ? 'png' : 'jpg', p.n);
    const now = Date.now();
    const files = blobs.map((b, i) => new File([b], names[i], { type, lastModified: now + i }));
    const out = await prepareOutputs(files);
    if (job !== state.job) { releaseOutputs(out); return; }
    state.out = out;
    const dims = `${p.out.w}×${p.out.h} px`;
    blobs.forEach((b, i) => {
      slots.imgs[i].src = out.src(i);
      slots.infos[i].textContent = `${dims} · ${formatBytes(b.size)}`;
    });

    const heavy = blobs.some((b) => b.size > X_MAX_BYTES);
    el.warn.hidden = !heavy;
    if (heavy) {
      el.warn.textContent = 'Almeno un file supera i 5 MB ammessi da X: scegli JPEG, riduci la qualità o il lato lungo.';
    }

    el.share.hidden = !canShareFiles(files);
    el.pressHint.hidden = !IS_TOUCH;
    for (const b of [el.share, el.dlAll, ...slots.buttons]) b.disabled = false;
    statusClear();
    if (p.out.scale < 1) status(`Ogni immagine ridotta a ${dims} (limite ${s.maxSide} px)`);
  } catch (err) {
    if (job === state.job) status(err.message || 'Errore durante l\'elaborazione.', 'err');
  }
}

/* ------------------------------------------------------------ avvio */

function init() {
  el.ver.textContent = `v${VERSION}`;
  document.getElementById('ver2').textContent = `v${VERSION}`;
  el.ver.addEventListener('click', () => status(diagnostics(), 'info'));
  loadSettings();
  buildControls();
  syncControls();
  mosaic.sync();
  applyMode();
  registerServiceWorker();
}

/**
 * Service worker. Quando una nuova versione prende il controllo della pagina
 * (evento controllerchange) si ricarica una sola volta, così tutti i file
 * appartengono alla stessa versione; se c'è una foto aperta si avvisa soltanto,
 * per non perdere il lavoro.
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;   // primo avvio: nulla da aggiornare
    if (state.img) {
      status('Nuova versione disponibile: ricarica la pagina per usarla.', 'info');
      return;
    }
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline non disponibile */ });
}

init();
