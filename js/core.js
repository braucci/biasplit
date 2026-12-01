/**
 * BiaSplit — motore geometrico (core)
 * ------------------------------------------------------------
 * Funzioni pure, senza DOM: testabili in Node (`npm test`) e
 * riutilizzate dal browser. Tutte le grandezze sono in pixel
 * interi del sistema di riferimento dell'immagine sorgente
 * (origine in alto a sinistra, x verso destra, y verso il basso).
 *
 * © 2026 B. Raucci — Licenza MIT
 */

export const VERSION = '1.3.0';

/** Lato lungo massimo accettato da X prima del ricampionamento lato server. */
export const X_MAX_SIDE = 4096;

/** Peso massimo di una foto caricata su X (5 MB). */
export const X_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Area massima di un <canvas> su Safari iOS (4096 × 4096 px).
 * Oltre questo limite il canvas viene restituito vuoto, senza errori.
 */
export const IOS_CANVAS_MAX_AREA = 16_777_216;

/** Rapporti d'aspetto (larghezza / altezza) del panorama complessivo. */
export const ASPECTS = Object.freeze({
  originale: null,
  '2:1': 2,
  '16:9': 16 / 9,
  '7:4': 7 / 4,
  '3:2': 3 / 2,
  '4:3': 4 / 3,
  '1:1': 1,
  '3:4': 3 / 4,
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Rettangolo di ritaglio dell'immagine W×H al rapporto `ratio` (= w/h).
 * Il ritaglio sottrae materiale lungo un solo asse; `t ∈ [0, 1]` lo
 * posiziona lungo quell'asse (0 = sinistra/alto, 0.5 = centro, 1 = destra/basso).
 *
 * @param {number} W  larghezza sorgente [px]
 * @param {number} H  altezza sorgente [px]
 * @param {number|null} ratio  rapporto desiderato, `null` = nessun ritaglio
 * @param {number} [t=0.5]  posizione normalizzata del ritaglio
 * @returns {{x:number,y:number,w:number,h:number,axis:'x'|'y'|null}}
 */
export function cropRect(W, H, ratio, t = 0.5) {
  if (!(W > 0 && H > 0)) throw new RangeError('Dimensioni sorgente non valide');
  t = clamp(Number.isFinite(t) ? t : 0.5, 0, 1);
  if (ratio == null) return { x: 0, y: 0, w: W, h: H, axis: null };

  if (W / H > ratio) {
    // Immagine "più larga" del bersaglio: si taglia in larghezza.
    const w = clamp(Math.round(H * ratio), 2, W);
    return { x: Math.round((W - w) * t), y: 0, w, h: H, axis: w < W ? 'x' : null };
  }
  // Immagine "più alta" del bersaglio: si taglia in altezza.
  const h = clamp(Math.round(W / ratio), 1, H);
  return { x: 0, y: Math.round((H - h) * t), w: W, h, axis: h < H ? 'y' : null };
}

/** Numero massimo di immagini in un post di X. */
export const MAX_PARTS = 4;

/** Etichette di posizione delle parti, per numero di parti. */
export const PART_LABELS = Object.freeze({
  2: ['sinistra', 'destra'],
  3: ['sinistra', 'centro', 'destra'],
  4: ['sinistra', 'centro-sinistra', 'centro-destra', 'destra'],
});

/**
 * Divide il ritaglio in n parti congruenti, eliminando fra due parti
 * consecutive una fascia che compensa la fessura con cui X separa le immagini.
 *
 * Detto c la larghezza a schermo di ciascuna immagine e s la fessura,
 * ρ = s/c. Affinché una retta che attraversa le fessure resti allineata,
 * ogni fascia nascosta deve valere, in pixel immagine, ρ·h, dove h è la
 * larghezza di una parte. Dal vincolo w = n·h + (n−1)·ρ·h segue
 *
 *        h = w / (n + (n−1)·ρ),
 *
 * e le n−1 fasce si spartiscono il resto intero w − n·h nel modo più
 * uniforme possibile (differenze di al più 1 px).
 *
 * @param {{x:number,y:number,w:number,h:number}} crop
 * @param {number} [n=2]    numero di parti (2–4)
 * @param {number} [rho=0]  rapporto fessura/parte (es. 0.02 = 2 %)
 */
export function splitParts(crop, n = 2, rho = 0) {
  n = clamp(Math.round(Number.isFinite(n) ? n : 2), 2, MAX_PARTS);
  rho = clamp(Number.isFinite(rho) ? rho : 0, 0, 0.5);
  const w = Math.floor(crop.w / (n + (n - 1) * rho));
  if (w < 1) throw new RangeError('Immagine troppo stretta per essere divisa');
  const total = crop.w - n * w;
  const strips = [];
  for (let k = 0; k < n - 1; k++) {
    strips.push(Math.floor((total * (k + 1)) / (n - 1)) - Math.floor((total * k) / (n - 1)));
  }
  const parts = [];
  let x = crop.x;
  for (let k = 0; k < n; k++) {
    parts.push({ x, y: crop.y, w, h: crop.h });
    x += w + (strips[k] || 0);
  }
  return { parts, strips };
}

/** Caso n = 2 (compatibilità): metà sinistra, metà destra, fascia centrale. */
export function splitRects(crop, rho = 0) {
  const { parts, strips } = splitParts(crop, 2, rho);
  return { left: parts[0], right: parts[1], strip: strips[0] };
}

/**
 * Dimensioni d'uscita di una metà w×h: si riduce (mai si ingrandisce)
 * finché il lato lungo è ≤ maxSide e l'area è ≤ maxArea.
 * Si arrotonda per difetto, così i limiti non vengono mai superati.
 */
export function outputSize(w, h, maxSide = X_MAX_SIDE, maxArea = IOS_CANVAS_MAX_AREA) {
  const s = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(maxArea / (w * h)));
  if (s >= 1) return { w, h, scale: 1 };
  return { w: Math.max(1, Math.floor(w * s)), h: Math.max(1, Math.floor(h * s)), scale: s };
}

/**
 * Catena di ricampionamento: ogni passo riduce al più di un fattore 2,
 * il che limita l'aliasing anche sui browser con filtro bilineare.
 * Restituisce le dimensioni intermedie, dall'ultima (più grande) alla
 * finale. I passi che superano `maxArea` vengono scartati.
 */
export function downscaleSteps(srcW, srcH, dstW, dstH, maxArea = IOS_CANVAS_MAX_AREA) {
  const steps = [{ w: dstW, h: dstH }];
  let w = dstW, h = dstH;
  while (w * 2 < srcW && h * 2 < srcH) {
    w *= 2; h *= 2;
    if (w * h <= maxArea) steps.unshift({ w, h });
  }
  return steps;
}

/**
 * Nomi dei file d'uscita, nell'ordine di pubblicazione:
 * n = 2 → `<base>_1_sx`, `<base>_2_dx`;  n = 3 → `_1_sx`, `_2_centro`, `_3_dx`;
 * n = 4 → `_1_sx`, `_2_centro-sx`, `_3_centro-dx`, `_4_dx`.
 */
export function outputNames(originalName, ext, n = 2) {
  const base = String(originalName || '')
    .replace(/\.[^.]*$/, '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'panorama';
  const short = { sinistra: 'sx', destra: 'dx', centro: 'centro', 'centro-sinistra': 'centro-sx', 'centro-destra': 'centro-dx' };
  return PART_LABELS[clamp(n, 2, MAX_PARTS)].map((l, i) => `${base}_${i + 1}_${short[l]}.${ext}`);
}

/** Formattazione del peso di un file (multipli binari, virgola decimale). */
export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 2 : 1).replace('.', ',')} ${u[i]}`;
}

/**
 * Pianifica l'intera operazione: ritaglio, divisione, dimensioni d'uscita.
 * Verifica gli invarianti geometrici e lancia un errore se uno è violato.
 */
export function plan(W, H, { ratio = null, t = 0.5, rho = 0, maxSide = X_MAX_SIDE, n = 2 } = {}) {
  const crop = cropRect(W, H, ratio, t);
  const { parts, strips } = splitParts(crop, n, rho);
  const out = outputSize(parts[0].w, parts[0].h, maxSide);
  const p = {
    W, H, crop, parts, strips, out, n: parts.length,
    // compatibilità con il caso a due metà
    left: parts[0], right: parts[parts.length - 1], strip: strips.reduce((a, b) => a + b, 0),
  };
  checkInvariants(p);
  return p;
}

/** Invarianti geometrici (asserzioni incorporate nel motore). */
export function checkInvariants({ W, H, crop, parts, strips, out }) {
  const fail = (msg) => { throw new Error(`Invariante violato: ${msg}`); };
  if (crop.x < 0 || crop.y < 0 || crop.x + crop.w > W || crop.y + crop.h > H) fail('ritaglio fuori immagine');
  if (parts.length !== strips.length + 1) fail('numero di fasce incoerente');
  if (parts[0].x !== crop.x) fail('prima parte non allineata al bordo');
  for (let k = 0; k < parts.length; k++) {
    const a = parts[k];
    if (a.w !== parts[0].w || a.h !== parts[0].h || a.y !== crop.y) fail('parti non congruenti');
    if (k < strips.length) {
      if (strips[k] < 0) fail('fascia negativa');
      if (a.x + a.w + strips[k] !== parts[k + 1].x) fail('parti non contigue alle fasce');
    }
  }
  const last = parts[parts.length - 1];
  if (last.x + last.w !== crop.x + crop.w) fail('ultima parte non allineata al bordo');
  if (Math.max(...strips) - Math.min(...strips) > 1) fail('fasce non uniformi');
  if (out.w > parts[0].w || out.h > parts[0].h) fail('ingrandimento non ammesso');
  if (out.w * out.h > IOS_CANVAS_MAX_AREA) fail('area canvas oltre il limite iOS');
  return true;
}
