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

export const VERSION = '1.2.1';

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

/**
 * Divide il ritaglio in due metà congruenti, eliminando al centro una
 * fascia che compensa la fessura con cui X separa le due immagini.
 *
 * Detto c la larghezza a schermo di ciascuna immagine e s la fessura,
 * ρ = s/c. Affinché una retta che attraversa la fessura resti allineata,
 * la fascia nascosta deve valere, in pixel immagine, w_s = ρ·h, dove h
 * è la larghezza di una metà. Dal vincolo w = 2h + w_s segue
 *
 *        h = w / (2 + ρ),      w_s = w − 2h.
 *
 * @param {{x:number,y:number,w:number,h:number}} crop
 * @param {number} [rho=0]  rapporto fessura/metà (es. 0.027 = 2,7 %)
 */
export function splitRects(crop, rho = 0) {
  rho = clamp(Number.isFinite(rho) ? rho : 0, 0, 0.5);
  const half = Math.floor(crop.w / (2 + rho));
  if (half < 1) throw new RangeError('Immagine troppo stretta per essere divisa');
  const strip = crop.w - 2 * half;
  const left = { x: crop.x, y: crop.y, w: half, h: crop.h };
  const right = { x: crop.x + crop.w - half, y: crop.y, w: half, h: crop.h };
  return { left, right, strip };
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

/** Nomi dei file d'uscita: `<base>_1_sx.<ext>`, `<base>_2_dx.<ext>`. */
export function outputNames(originalName, ext) {
  const base = String(originalName || '')
    .replace(/\.[^.]*$/, '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'panorama';
  return [`${base}_1_sx.${ext}`, `${base}_2_dx.${ext}`];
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
export function plan(W, H, { ratio = null, t = 0.5, rho = 0, maxSide = X_MAX_SIDE } = {}) {
  const crop = cropRect(W, H, ratio, t);
  const { left, right, strip } = splitRects(crop, rho);
  const out = outputSize(left.w, left.h, maxSide);
  const p = { W, H, crop, left, right, strip, out };
  checkInvariants(p);
  return p;
}

/** Invarianti geometrici (asserzioni incorporate nel motore). */
export function checkInvariants({ W, H, crop, left, right, strip, out }) {
  const fail = (msg) => { throw new Error(`Invariante violato: ${msg}`); };
  if (crop.x < 0 || crop.y < 0 || crop.x + crop.w > W || crop.y + crop.h > H) fail('ritaglio fuori immagine');
  if (left.w !== right.w || left.h !== right.h) fail('metà non congruenti');
  if (left.x + left.w + strip !== right.x) fail('metà non contigue alla fascia centrale');
  if (right.x + right.w !== crop.x + crop.w) fail('metà destra non allineata al bordo');
  if (strip < 0) fail('fascia centrale negativa');
  if (out.w > left.w || out.h > left.h) fail('ingrandimento non ammesso');
  if (out.w * out.h > IOS_CANVAS_MAX_AREA) fail('area canvas oltre il limite iOS');
  return true;
}
