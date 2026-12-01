/**
 * BiaSplit — pipeline di rendering su <canvas>
 * ------------------------------------------------------------
 * Decodifica dell'immagine, estrazione delle regioni, riduzione
 * progressiva ed esportazione in JPEG/PNG. Dipende dal DOM ma non
 * dall'interfaccia: è usata sia da app.js sia da test/pixel-check.html.
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { downscaleSteps, outputSize } from './core.js';

/** Crea un canvas w×h. */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Libera la memoria di un canvas (essenziale su Safari iOS). */
export function releaseCanvas(c) {
  if (c && c.width !== undefined) { c.width = 0; c.height = 0; }
}

/**
 * Decodifica tramite elemento <img>. Si attende l'evento `load` e solo dopo
 * si tenta `decode()`: alcuni browser rifiutano `decode()` su immagini grandi
 * pur avendole caricate correttamente, e quel rifiuto non deve essere fatale.
 */
function decodeViaElement(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const fail = () => { URL.revokeObjectURL(url); reject(new Error('decodifica')); };
    img.onload = async () => {
      try { await img.decode(); } catch { /* la decodifica avverrà al primo drawImage */ }
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ img, url, width: img.naturalWidth, height: img.naturalHeight });
      } else fail();
    };
    img.onerror = fail;
    img.src = url;
  });
}

/** Riconosce un file HEIF/HEIC dal tipo, dall'estensione o dalla firma `ftyp`. */
export async function isHeif(blob) {
  if (/image\/hei[cf]/i.test(blob.type || '') || /\.hei[cf]$/i.test(blob.name || '')) return true;
  try {
    const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const brand = String.fromCharCode(...head.subarray(4, 12));
    return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand);
  } catch {
    return false;
  }
}

/**
 * Decodifica un Blob/File immagine. L'orientamento EXIF viene applicato
 * dal browser (image-orientation: from-image), quindi naturalWidth e
 * naturalHeight sono già quelli della foto "dritta".
 * I file HEIC sono decodificati solo dai browser Apple (Safari, e tutti i
 * browser su iOS/iPadOS); altrove si segnala il caso con un messaggio esplicito.
 *
 * @param {Blob} blob
 */
export async function loadImage(blob) {
  try {
    return await decodeViaElement(blob);
  } catch {
    if (await isHeif(blob)) {
      throw new Error('File HEIC: questo browser non lo decodifica. Aprilo con Safari oppure esportalo in JPEG (Foto → File → Esporta).');
    }
    throw new Error('Il browser non riesce a decodificare questo file.');
  }
}

/** Blob → data: URL (necessario per salvare e scaricare nei browser iOS diversi da Safari). */
export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Copia la regione `rect` di `src` in un nuovo canvas outW×outH.
 * Se le dimensioni coincidono la copia è pixel per pixel (smoothing
 * disattivato); altrimenti la riduzione avviene per passi di fattore ≤ 2.
 *
 * @param {CanvasImageSource} src
 * @param {{x:number,y:number,w:number,h:number}} rect
 * @param {number} outW
 * @param {number} outH
 * @param {string|null} [background]  colore di fondo (per JPEG), null = trasparente
 */
export function renderRegion(src, rect, outW, outH, background = null) {
  const steps = downscaleSteps(rect.w, rect.h, outW, outH);
  let cur = src;
  let r = rect;
  steps.forEach((st, i) => {
    const c = makeCanvas(st.w, st.h);
    const ctx = c.getContext('2d');
    const identity = st.w === r.w && st.h === r.h;
    ctx.imageSmoothingEnabled = !identity;
    ctx.imageSmoothingQuality = 'high';
    if (background && i === steps.length - 1) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, st.w, st.h);
    }
    ctx.drawImage(cur, r.x, r.y, r.w, r.h, 0, 0, st.w, st.h);
    if (cur !== src) releaseCanvas(cur);
    cur = c;
    r = { x: 0, y: 0, w: st.w, h: st.h };
  });
  return cur;
}

/** Promessa attorno a canvas.toBlob. */
export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Esportazione non riuscita: memoria insufficiente?'))),
      type,
      quality,
    );
  });
}

/**
 * Genera un Blob per ciascuna parte (da sinistra a destra) secondo il piano
 * calcolato da core.plan(). Le parti sono elaborate in sequenza per contenere
 * il picco di memoria.
 */
export async function renderParts(src, p, { type = 'image/jpeg', quality = 0.92 } = {}) {
  const bg = type === 'image/jpeg' ? '#ffffff' : null;
  const blobs = [];
  for (const rect of p.parts || [p.left, p.right]) {
    const c = renderRegion(src, rect, p.out.w, p.out.h, bg);
    try {
      blobs.push(await canvasToBlob(c, type, quality));
    } finally {
      releaseCanvas(c);
    }
  }
  return blobs;
}

/** Nome storico, per compatibilità. */
export const renderHalves = renderParts;

/** Copia ridotta dell'intera immagine per le anteprime a schermo. */
export function makePreview(src, W, H, maxSide = 1400) {
  const o = outputSize(W, H, maxSide);
  return { canvas: renderRegion(src, { x: 0, y: 0, w: W, h: H }, o.w, o.h), k: o.w / W };
}
