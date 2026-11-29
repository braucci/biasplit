/**
 * BiaSplit — servizi d'interfaccia condivisi dai moduli
 * ------------------------------------------------------------
 * Rilevamento dell'ambiente, messaggi di stato, condivisione e
 * scaricamento dei file generati.
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { blobToDataURL } from './render.js';

/* Ambiente. Su iOS tutti i browser usano WebKit tramite WKWebView, che a
 * differenza di Safari non scarica i blob: URL; i data: URL invece funzionano.
 * Chrome per iOS inietta l'oggetto __gCrWeb, Firefox per iOS __firefox__. */
const UA = navigator.userAgent;
export const IS_IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
export const IOS_THIRD_PARTY = IS_IOS && (/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(UA) || '__gCrWeb' in window || '__firefox__' in window);
export const USE_DATA_URL = IOS_THIRD_PARTY;
export const IS_TOUCH = window.matchMedia?.('(pointer: coarse)').matches ?? false;

export const fmtPct = (v, d = 1) => `${Number(v).toFixed(d).replace('.', ',')} %`;

/* ------------------------------------------------------------ stato */

const statusEl = () => document.getElementById('status');
let statusTimer = 0;

/** Messaggio in basso. kind: '' | 'busy' (resta visibile) | 'err' | 'info'. */
export function status(msg, kind = '') {
  const el = statusEl();
  clearTimeout(statusTimer);
  el.textContent = msg;
  el.className = `status mono show ${kind}`;
  if (kind !== 'busy') {
    statusTimer = setTimeout(() => el.classList.remove('show'), kind === 'err' || kind === 'info' ? 6000 : 2200);
  }
}
export const statusClear = () => statusEl().classList.remove('show');

/* ------------------------------------------------------------ file d'uscita */

/**
 * Prepara i collegamenti per una serie di File: blob: URL ovunque e, su iOS,
 * anche data: URL (gli unici che WKWebView sa salvare con pressione prolungata
 * o scaricare).
 */
export async function prepareOutputs(files) {
  const urls = files.map((f) => URL.createObjectURL(f));
  const dataUrls = IS_IOS ? await Promise.all(files.map(blobToDataURL)) : [];
  return { files, urls, dataUrls, src: (i) => dataUrls[i] || urls[i] };
}

/** Libera i blob: URL di un'uscita precedente. */
export function releaseOutputs(out) {
  out?.urls?.forEach((u) => URL.revokeObjectURL(u));
}

export function canShareFiles(files) {
  try {
    return !!(navigator.canShare && navigator.share && navigator.canShare({ files }));
  } catch {
    return false;
  }
}

export async function shareFiles(files) {
  try {
    // Nessun titolo né testo: su iOS la loro presenza può far ignorare i file.
    await navigator.share({ files });
  } catch (err) {
    if (err?.name !== 'AbortError') {
      status(IS_TOUCH
        ? 'Condivisione non disponibile: tieni premuta l\'immagine e scegli “Salva in Foto”.'
        : 'Condivisione non disponibile: usa i pulsanti di scaricamento.', 'err');
    }
  }
}

export function downloadOutput(out, i) {
  if (!out?.files?.[i]) return;
  const a = document.createElement('a');
  a.href = USE_DATA_URL && out.dataUrls[i] ? out.dataUrls[i] : out.urls[i];
  a.download = out.files[i].name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
}

/** Riepilogo dell'ambiente, mostrato toccando il numero di versione. */
export function diagnostics() {
  const engine = IS_IOS
    ? (IOS_THIRD_PARTY ? 'iOS · browser WebKit di terze parti' : 'iOS · Safari')
    : (/Edg\//.test(UA) ? 'Edge' : /Chrome\//.test(UA) ? 'Chrome' : /Firefox\//.test(UA) ? 'Firefox' : /Safari\//.test(UA) ? 'Safari' : 'altro');
  const probe = [new File([new Uint8Array(1)], 'x.jpg', { type: 'image/jpeg' })];
  return `${engine} · condivisione file: ${canShareFiles(probe) ? 'sì' : 'no'} · download: ${USE_DATA_URL ? 'data URL' : 'blob URL'}`;
}
