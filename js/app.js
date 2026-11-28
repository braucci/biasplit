/**
 * BiaSplit — interfaccia
 * ------------------------------------------------------------
 * Collega il motore (core.js) e la pipeline di rendering (render.js)
 * agli elementi della pagina. Nessun dato lascia il dispositivo.
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { VERSION, ASPECTS, X_MAX_BYTES, plan as makePlan, outputNames, formatBytes } from './core.js';
import { loadImage, renderHalves, makePreview, releaseCanvas, blobToDataURL } from './render.js';

/* Ambiente. Su iOS tutti i browser usano WebKit tramite WKWebView, che a
 * differenza di Safari non scarica i blob: URL; i data: URL invece funzionano.
 * Chrome per iOS inietta l'oggetto __gCrWeb, Firefox per iOS __firefox__. */
const UA = navigator.userAgent;
const IS_IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const IOS_THIRD_PARTY = IS_IOS && (/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(UA) || '__gCrWeb' in window || '__firefox__' in window);
const USE_DATA_URL = IOS_THIRD_PARTY;
const IS_TOUCH = window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** Fessura simulata nell'anteprima: ≈ 2 % (misurata su X per iPad: 8 px su 421 px). */
const X_GAP_RHO = 0.02;
const PREVIEW_MAX = 1400;
const DEBOUNCE_MS = 350;
const STORE_KEY = 'biasplit:settings';

const $ = (id) => document.getElementById(id);
const el = {
  drop: $('drop'), file: $('file'), pickLabel: $('pickLabel'), meta: $('meta'), work: $('work'),
  src: $('srcCanvas'), aspects: $('aspects'), posField: $('posField'), pos: $('pos'), posOut: $('posOut'),
  rho: $('rho'), rhoOut: $('rhoOut'), maxSide: $('maxSide'), fmt: $('fmt'), qField: $('qField'),
  q: $('q'), qOut: $('qOut'), xgrid: $('xgrid'), pvL: $('pvL'), pvR: $('pvR'),
  o1: $('o1'), o2: $('o2'), warn: $('warn'), share: $('share'), dl1: $('dl1'), dl2: $('dl2'),
  dlBoth: $('dlBoth'), status: $('status'), img1: $('img1'), img2: $('img2'),
  pressHint: $('pressHint'), ver: $('ver'),
};

const state = {
  name: '', img: null, imgUrl: null, W: 0, H: 0,
  preview: null, k: 1,
  settings: { aspect: 'originale', t: 0.5, rho: 0, maxSide: 4096, fmt: 'jpeg', q: 92 },
  plan: null, files: null, urls: [], dataUrls: [], job: 0, timer: 0,
};

/* ------------------------------------------------------------ utilità */

const fmtPct = (v, d = 1) => `${Number(v).toFixed(d).replace('.', ',')} %`;

let statusTimer = 0;
function status(msg, kind = '') {
  clearTimeout(statusTimer);
  el.status.textContent = msg;
  el.status.className = `status mono show ${kind}`;
  if (kind !== 'busy') statusTimer = setTimeout(() => el.status.classList.remove('show'), kind === 'err' || kind === 'info' ? 6000 : 2200);
}
const statusClear = () => el.status.classList.remove('show');

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (s && typeof s === 'object') {
      if (s.aspect in ASPECTS) state.settings.aspect = s.aspect;
      if (Number.isFinite(s.rho)) state.settings.rho = Math.min(6, Math.max(0, s.rho));
      if ([4096, 3072, 2048, 1600].includes(s.maxSide)) state.settings.maxSide = s.maxSide;
      if (s.fmt === 'jpeg' || s.fmt === 'png') state.settings.fmt = s.fmt;
      if (Number.isFinite(s.q)) state.settings.q = Math.min(100, Math.max(70, s.q));
    }
  } catch { /* archiviazione non disponibile: si usano i valori predefiniti */ }
}
function saveSettings() {
  try {
    const { aspect, rho, maxSide, fmt, q } = state.settings;
    localStorage.setItem(STORE_KEY, JSON.stringify({ aspect, rho, maxSide, fmt, q }));
  } catch { /* nessuna persistenza: non è un errore */ }
}

/* ------------------------------------------------------------ controlli */

function buildControls() {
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

  el.file.addEventListener('change', () => { if (el.file.files[0]) openFile(el.file.files[0]); el.file.value = ''; });
  el.share.addEventListener('click', share);
  el.dl1.addEventListener('click', () => download(0));
  el.dl2.addEventListener('click', () => download(1));
  el.dlBoth.addEventListener('click', () => { download(0); setTimeout(() => download(1), 450); });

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

/* ------------------------------------------------------------ caricamento */

async function openFile(file) {
  if (!file) return;
  status('Lettura della foto…', 'busy');
  try {
    const { img, url, width, height } = await loadImage(file);
    if (state.imgUrl) URL.revokeObjectURL(state.imgUrl);
    if (state.preview) releaseCanvas(state.preview);
    Object.assign(state, { name: file.name || 'panorama', img, imgUrl: url, W: width, H: height });
    const pv = makePreview(img, width, height, PREVIEW_MAX);
    state.preview = pv.canvas;
    state.k = pv.k;

    el.meta.hidden = false;
    el.meta.textContent = `${state.name} · ${width}×${height} px · ${(width * height / 1e6).toFixed(1).replace('.', ',')} MP`;
    el.drop.classList.add('loaded');
    el.pickLabel.textContent = 'Cambia foto';
    el.work.hidden = false;
    statusClear();
    changed();
  } catch (err) {
    status(err.message || 'Impossibile aprire il file.', 'err');
  }
}

/* ------------------------------------------------------------ aggiornamento */

/** Ricalcola il piano e le anteprime; pianifica la generazione dei file. */
function changed(geometry = true) {
  saveSettings();
  if (!state.img) return;
  if (geometry) {
    const s = state.settings;
    try {
      state.plan = makePlan(state.W, state.H, {
        ratio: ASPECTS[s.aspect], t: s.t, rho: s.rho / 100, maxSide: s.maxSide,
      });
    } catch (err) {
      status(err.message, 'err');
      return;
    }
    el.posField.classList.toggle('off', !state.plan.crop.axis);
    drawSource();
    drawX();
  }
  invalidateOutputs();
  clearTimeout(state.timer);
  state.timer = setTimeout(generate, DEBOUNCE_MS);
}

function drawSource() {
  const { crop, left, right, strip } = state.plan;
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

  // fascia centrale eliminata, tratteggio obliquo
  if (strip > 0) {
    const sx = (left.x + left.w) * k, sw = strip * k;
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
  }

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
  for (const x of new Set([(left.x + left.w) * k, right.x * k])) {
    ctx.beginPath();
    ctx.moveTo(x, cr.y);
    ctx.lineTo(x, cr.y + cr.h);
    ctx.stroke();
  }
  ctx.restore();

  // etichette 1 e 2
  const fs = Math.max(12, pv.width / 28);
  ctx.font = `600 ${fs}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'top';
  const label = (txt, x) => {
    const pad = fs * 0.35, w = ctx.measureText(txt).width + pad * 2;
    ctx.fillStyle = 'rgba(10, 14, 19, 0.8)';
    ctx.fillRect(x, cr.y + fs * 0.5, w, fs + pad * 1.4);
    ctx.fillStyle = '#4fd8ff';
    ctx.fillText(txt, x + pad, cr.y + fs * 0.5 + pad * 0.8);
  };
  label('1', left.x * k + fs * 0.5);
  label('2', right.x * k + fs * 0.5);
}

function drawX() {
  const { left, right } = state.plan;
  const k = state.k;
  const w = Math.max(1, Math.round(left.w * k));
  const h = Math.max(1, Math.round(left.h * k));
  for (const [cv, r] of [[el.pvL, left], [el.pvR, right]]) {
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.preview, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, w, h);
  }
  layoutX();
}

/** Limita l'altezza dell'anteprima affiancata a circa metà schermo. */
function layoutX() {
  if (!state.plan) return;
  const { left } = state.plan;
  const totalRatio = (2 + X_GAP_RHO) * (left.w / left.h);
  const maxH = Math.min(window.innerHeight * 0.55, 620);
  const avail = el.xgrid.parentElement.clientWidth - 28;
  el.xgrid.style.width = `${Math.max(120, Math.min(avail, maxH * totalRatio))}px`;
  el.xgrid.style.columnGap = `${(X_GAP_RHO / (2 + X_GAP_RHO)) * 100}%`;
}

/* ------------------------------------------------------------ generazione */

function invalidateOutputs() {
  state.job++;
  el.img1.removeAttribute('src');
  el.img2.removeAttribute('src');
  state.urls.forEach((u) => URL.revokeObjectURL(u));
  state.urls = [];
  state.dataUrls = [];
  state.files = null;
  for (const b of [el.share, el.dl1, el.dl2, el.dlBoth]) b.disabled = true;
  if (state.plan) {
    const o = state.plan.out;
    el.o1.textContent = el.o2.textContent = `${o.w}×${o.h} px · …`;
  }
}

async function generate() {
  const job = state.job;
  const p = state.plan;
  const s = state.settings;
  const type = s.fmt === 'png' ? 'image/png' : 'image/jpeg';
  status('Elaborazione…', 'busy');
  try {
    const blobs = await renderHalves(state.img, p, { type, quality: s.q / 100 });
    if (job !== state.job) return; // superato da una modifica successiva
    const names = outputNames(state.name, s.fmt === 'png' ? 'png' : 'jpg');
    const now = Date.now();
    const files = blobs.map((b, i) => new File([b], names[i], { type, lastModified: now + i }));
    // Su iOS le immagini mostrate e i collegamenti di download usano data: URL,
    // gli unici che WKWebView sa salvare (pressione prolungata, download).
    const dataUrls = IS_IOS ? await Promise.all(files.map(blobToDataURL)) : [];
    if (job !== state.job) return;
    state.files = files;
    state.urls = files.map((f) => URL.createObjectURL(f));
    state.dataUrls = dataUrls;
    el.img1.src = dataUrls[0] || state.urls[0];
    el.img2.src = dataUrls[1] || state.urls[1];

    const dims = `${p.out.w}×${p.out.h} px`;
    el.o1.textContent = `${dims} · ${formatBytes(blobs[0].size)}`;
    el.o2.textContent = `${dims} · ${formatBytes(blobs[1].size)}`;

    const heavy = blobs.some((b) => b.size > X_MAX_BYTES);
    el.warn.hidden = !heavy;
    if (heavy) {
      el.warn.textContent = 'Almeno un file supera i 5 MB ammessi da X: scegli JPEG, riduci la qualità o il lato lungo.';
    }

    const canShare = canShareFiles(state.files);
    el.share.hidden = !canShare;
    el.pressHint.hidden = !IS_TOUCH;
    for (const b of [el.share, el.dl1, el.dl2, el.dlBoth]) b.disabled = false;
    statusClear();
    if (p.out.scale < 1) status(`Ridotte a ${dims} (limite ${s.maxSide} px)`);
  } catch (err) {
    if (job === state.job) status(err.message || 'Errore durante l\'elaborazione.', 'err');
  }
}

/* ------------------------------------------------------------ salvataggio */

function canShareFiles(files) {
  try {
    return !!(navigator.canShare && navigator.share && navigator.canShare({ files }));
  } catch {
    return false;
  }
}

async function share() {
  if (!state.files) return;
  try {
    // Nessun titolo né testo: su iOS la loro presenza può far ignorare i file.
    await navigator.share({ files: state.files });
  } catch (err) {
    if (err?.name !== 'AbortError') {
      status(IS_TOUCH
        ? 'Condivisione non disponibile: tieni premute le immagini e scegli “Salva in Foto”.'
        : 'Condivisione non disponibile: usa i pulsanti di scaricamento.', 'err');
    }
  }
}

function download(i) {
  if (!state.files) return;
  const a = document.createElement('a');
  a.href = USE_DATA_URL && state.dataUrls[i] ? state.dataUrls[i] : state.urls[i];
  a.download = state.files[i].name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
}

/** Riepilogo dell'ambiente, mostrato toccando il numero di versione. */
function diagnostics() {
  const engine = IS_IOS
    ? (IOS_THIRD_PARTY ? 'iOS · browser WebKit di terze parti' : 'iOS · Safari')
    : (/Edg\//.test(UA) ? 'Edge' : /Chrome\//.test(UA) ? 'Chrome' : /Firefox\//.test(UA) ? 'Firefox' : /Safari\//.test(UA) ? 'Safari' : 'altro');
  const probe = [new File([new Uint8Array(1)], 'x.jpg', { type: 'image/jpeg' })];
  return `${engine} · condivisione file: ${canShareFiles(probe) ? 'sì' : 'no'} · download: ${USE_DATA_URL ? 'data URL' : 'blob URL'}`;
}

/* ------------------------------------------------------------ avvio */

function init() {
  el.ver.textContent = `v${VERSION}`;
  document.getElementById('ver2').textContent = `v${VERSION}`;
  el.ver.addEventListener('click', () => status(diagnostics(), 'info'));
  loadSettings();
  buildControls();
  syncControls();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline non disponibile */ });
  }
}

init();
