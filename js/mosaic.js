/**
 * BiaSplit — motore del modulo «Mosaico» (funzioni pure, senza DOM)
 * ------------------------------------------------------------
 * Una foto viene ricomposta come una griglia di tessere stampate
 * separatamente, accostate con una fuga, ritagliate in modo imperfetto
 * (lieve rotazione e traslazione) e con i bordi logori.
 *
 * Convenzioni: le lunghezze dei profili di bordo sono frazioni del lato
 * minore della tessera, così l'aspetto non dipende dalla risoluzione
 * (anteprima e file finale coincidono a meno della discretizzazione).
 *
 * © 2026 B. Raucci — Licenza MIT
 */

import { X_MAX_SIDE, IOS_CANVAS_MAX_AREA } from './core.js';

/** Valori predefiniti (percentuali e indici 0–100 come nell'interfaccia). */
export const MOSAIC_DEFAULTS = Object.freeze({
  rows: 3, cols: 3,
  gap: 2.5,      // fuga, % della larghezza nominale di una tessera
  margin: 3.5,   // margine esterno, % del lato minore della griglia
  wear: 55,      // usura dei bordi, 0–100
  jitter: 50,    // irregolarità del taglio, 0–100
  shadow: 45,    // ombra portata, 0–100
  gloss: 30,     // riflessi di resina, 0–100
  tone: 25,      // variazione tonale fra tessere, 0–100
  seed: 1,
});

/** Rotazione e traslazione massime richieste con irregolarità 100. */
export const JITTER_MAX_DEG = 1.2;
export const JITTER_MAX_SHIFT = 0.008; // frazione del lato minore della tessera

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------ numeri casuali */

/** Generatore pseudo-casuale mulberry32: deterministico dato il seme. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Combina più interi in un seme a 32 bit (FNV-1a con rimescolamento). */
export function hashSeed(...ints) {
  let h = 2166136261 >>> 0;
  for (const n of ints) {
    h ^= n >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/* ------------------------------------------------------------ rumore periodico */

/**
 * Rumore di valore 1D periodico su u ∈ [0, 1): n valori casuali sui nodi,
 * interpolati con la smootherstep 6t⁵ − 15t⁴ + 10t³ (derivate prima e
 * seconda continue). Il nodo n coincide con il nodo 0: profilo chiuso senza salti.
 */
export function makePeriodicNoise(rand, n) {
  const v = Float64Array.from({ length: n }, () => rand() * 2 - 1);
  return (u) => {
    const x = (((u % 1) + 1) % 1) * n;
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * f * (f * (f * 6 - 15) + 10);
    const a = v[i % n], b = v[(i + 1) % n];
    return a + (b - a) * s;
  };
}

/**
 * Moto browniano frazionario (fBm) periodico: somma di ottave a frequenza
 * doppia e ampiezza moltiplicata per `gain`. Risultato in [−1, 1].
 */
export function makeFbm(rand, baseCells, octaves = 5, gain = 0.5) {
  const layers = [];
  let amp = 1, total = 0;
  for (let k = 0; k < octaves; k++) {
    layers.push([makePeriodicNoise(rand, baseCells << k), amp]);
    total += amp;
    amp *= gain;
  }
  return (u) => {
    let s = 0;
    for (const [f, a] of layers) s += a * f(u);
    return s / total;
  };
}

/* ------------------------------------------------------------ impaginazione */

/**
 * Impaginazione del mosaico.
 *
 * Unità normalizzate: la griglia ha larghezza 1 e altezza H/W (stessa
 * proporzione della foto, nessun ritaglio). La foto riempie l'intera griglia,
 * fughe comprese: ogni tessera mostra ciò che le sta sotto, come una finestra
 * a più luci in cui i montanti nascondono una striscia di paesaggio.
 *
 * Non sovrapposizione: un punto della tessera a distanza ρ dal centro, ruotato
 * di θ, si sposta di 2ρ·sin(|θ|/2); con la traslazione δ lo spostamento massimo è
 * s = 2r·sin(θmax/2) + δmax, con r semidiagonale. Se s ≤ g/2 ogni tessera resta
 * nel proprio rettangolo nominale dilatato di g/2, e due dilatati adiacenti
 * hanno in comune al più un lato: le tessere non possono sovrapporsi.
 * Per questo θmax e δmax sono scalati del fattore κ = min(1, (g/2)/s).
 *
 * @returns {{width:number,height:number,scale:number,grid:object,tiles:object[],gap:number,kappa:number,thetaMax:number}}
 */
export function mosaicLayout(W, H, opts = {}, maxSide = X_MAX_SIDE, maxArea = IOS_CANVAS_MAX_AREA) {
  if (!(W > 0 && H > 0)) throw new RangeError('Dimensioni sorgente non valide');
  const o = { ...MOSAIC_DEFAULTS, ...opts };
  const rows = clamp(Math.round(o.rows), 1, 8);
  const cols = clamp(Math.round(o.cols), 1, 8);

  const gw = 1, gh = H / W;
  const g = clamp(o.gap / 100, 0, 0.2) * (gw / cols);
  const tw = (gw - (cols - 1) * g) / cols;
  const th = (gh - (rows - 1) * g) / rows;
  if (!(tw > 0 && th > 0)) throw new RangeError('Fuga troppo ampia per la griglia scelta');
  // il margine non scende sotto la fuga: le tessere di bordo, spostate al più
  // di g/2, restano dentro il foglio
  const m = Math.max(clamp(o.margin / 100, 0, 0.3) * Math.min(gw, gh), g);
  const TW = gw + 2 * m, TH = gh + 2 * m;

  // pixel per unità normalizzata: limiti di X e di iOS, nessun ingrandimento
  const s0 = Math.min(maxSide / Math.max(TW, TH), Math.sqrt(maxArea / (TW * TH)), W / gw);
  const width = Math.max(1, Math.floor(TW * s0));
  const height = Math.max(1, Math.floor(TH * s0));
  // scala ricalcolata sulle dimensioni intere: il contenuto non supera mai il foglio
  const s = Math.min(width / TW, height / TH);

  // irregolarità richiesta e fattore di sicurezza κ
  const j = clamp(o.jitter / 100, 0, 1);
  const thetaReq = j * JITTER_MAX_DEG * Math.PI / 180;
  const shiftReq = j * JITTER_MAX_SHIFT * Math.min(tw, th);
  const r = 0.5 * Math.hypot(tw, th);
  const need = 2 * r * Math.sin(thetaReq / 2) + shiftReq;
  const kappa = need > 0 ? Math.min(1, (g / 2) / need) : 1;
  const thetaMax = kappa * thetaReq;
  const shiftMax = kappa * shiftReq;

  const tiles = [];
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < cols; k++) {
      const seed = hashSeed(o.seed, i, k, rows, cols);
      const rand = mulberry32(seed);
      const theta = thetaMax * (2 * rand() - 1);
      const rho = shiftMax * Math.sqrt(rand());
      const phi = 2 * Math.PI * rand();
      tiles.push({
        i, j: k, seed,
        x: (m + k * (tw + g)) * s,
        y: (m + i * (th + g)) * s,
        w: tw * s,
        h: th * s,
        theta,
        dx: rho * Math.cos(phi) * s,
        dy: rho * Math.sin(phi) * s,
        tone: 2 * rand() - 1,
      });
    }
  }

  return {
    width, height, scale: s, rows, cols,
    grid: { x: m * s, y: m * s, w: gw * s, h: gh * s },
    gap: g * s, margin: m * s, kappa, thetaMax, shiftMax: shiftMax * s,
    tiles,
  };
}

/**
 * Verifica (per test e diagnostica) che ogni tessera, dopo rotazione e
 * traslazione, resti nel rettangolo nominale dilatato di g/2 e nel foglio.
 */
export function checkMosaicLayout(L, eps = 1e-6) {
  const half = L.gap / 2;
  for (const t of L.tiles) {
    const cx = t.x + t.w / 2 + t.dx, cy = t.y + t.h / 2 + t.dy;
    const c = Math.cos(t.theta), sn = Math.sin(t.theta);
    for (const [px, py] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = px * t.w / 2, ly = py * t.h / 2;
      const X = cx + lx * c - ly * sn, Y = cy + lx * sn + ly * c;
      if (X < t.x - half - eps || X > t.x + t.w + half + eps || Y < t.y - half - eps || Y > t.y + t.h + half + eps) {
        throw new Error(`Invariante violato: tessera (${t.i},${t.j}) oltre la mezza fuga`);
      }
      if (X < -eps || Y < -eps || X > L.width + eps || Y > L.height + eps) {
        throw new Error(`Invariante violato: tessera (${t.i},${t.j}) fuori dal foglio`);
      }
    }
  }
  return true;
}

/* ------------------------------------------------------------ profili di bordo */

/**
 * Profilo di bordo di una tessera. Restituisce due funzioni periodiche di
 * u ∈ [0, 1) (ascissa curvilinea normalizzata lungo il perimetro):
 *
 *  - outer(u): rientranza del supporto di carta rispetto al taglio nominale;
 *  - inner(u): rientranza del bordo dell'immagine stampata (sempre > outer),
 *    più ampia e ruvida, con «morsi» dove la stampa si è staccata.
 *
 * Valori in frazioni del lato minore della tessera, positivi verso l'interno.
 */
export function edgeProfile(seed, wear = MOSAIC_DEFAULTS.wear) {
  const w = clamp(wear / 100, 0, 1);
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const fo = makeFbm(rand, 22, 4, 0.5);
  const fi = makeFbm(rand, 48, 5, 0.62);

  const aO = 0.002 + 0.010 * w;   // ampiezza del bordo della carta
  const base = 0.002 + 0.008 * w; // fascia di carta sempre visibile
  const aI = 0.003 + 0.020 * w;   // ruvidità del bordo dell'immagine

  const chips = [];
  const nChips = Math.round(w * 9 * rand() + w * 3);
  for (let c = 0; c < nChips; c++) {
    chips.push({ u: rand(), half: 0.003 + 0.014 * rand(), depth: (0.004 + 0.026 * rand()) * w });
  }
  const chipAt = (u) => {
    let d = 0;
    for (const ch of chips) {
      let du = Math.abs(u - ch.u);
      du = Math.min(du, 1 - du);           // distanza periodica
      const t = du / ch.half;
      if (t < 1) { const q = 1 - t * t; d += ch.depth * q * q; }
    }
    return d;
  };

  const cornerR = [0, 1, 2, 3].map(() => 0.004 + (0.006 + 0.03 * w) * rand());
  const outer = (u) => aO * (0.5 + 0.5 * fo(u));
  const inner = (u) => outer(u) + base + aI * (0.5 + 0.5 * fi(u)) + chipAt(u);
  const maxChip = chips.reduce((a, c) => a + c.depth, 0);
  return { outer, inner, cornerR, aO, base, aI, maxInner: aO + base + aI + maxChip, nChips };
}

/**
 * Campionatore del perimetro di un rettangolo w×h con angoli arrotondati
 * (raggi r[0..3] in senso orario dall'angolo in alto a sinistra), percorso in
 * senso orario a partire dal lato superiore. Restituisce, per u ∈ [0, 1),
 * il punto (x, y) e la normale interna unitaria (nx, ny).
 */
export function roundedRectSampler(w, h, radii) {
  const lim = Math.min(w, h) / 4;
  const [r0, r1, r2, r3] = radii.map((r) => clamp(r, 0, lim));
  const q = Math.PI / 2;
  const segs = [
    { len: w - r0 - r1, f: (t) => ({ x: r0 + t, y: 0, nx: 0, ny: 1 }) },
    { len: q * r1, f: (t) => arc(w - r1, r1, r1, -q + t / (r1 || 1)) },
    { len: h - r1 - r2, f: (t) => ({ x: w, y: r1 + t, nx: -1, ny: 0 }) },
    { len: q * r2, f: (t) => arc(w - r2, h - r2, r2, t / (r2 || 1)) },
    { len: w - r2 - r3, f: (t) => ({ x: w - r2 - t, y: h, nx: 0, ny: -1 }) },
    { len: q * r3, f: (t) => arc(r3, h - r3, r3, q + t / (r3 || 1)) },
    { len: h - r3 - r0, f: (t) => ({ x: 0, y: h - r3 - t, nx: 1, ny: 0 }) },
    { len: q * r0, f: (t) => arc(r0, r0, r0, Math.PI + t / (r0 || 1)) },
  ];
  function arc(cx, cy, r, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: cx + r * c, y: cy + r * s, nx: -c, ny: -s };
  }
  const perimeter = segs.reduce((a, sg) => a + sg.len, 0);
  const sample = (u) => {
    let d = (((u % 1) + 1) % 1) * perimeter;
    for (const sg of segs) {
      if (d <= sg.len || sg === segs[segs.length - 1]) return sg.f(Math.min(d, sg.len));
      d -= sg.len;
    }
    return segs[0].f(0);
  };
  return { sample, perimeter };
}

/** Nome del file d'uscita: `<base>_mosaico_<righe>x<colonne>.<ext>`. */
export function mosaicName(originalName, rows, cols, ext) {
  const base = String(originalName || '')
    .replace(/\.[^.]*$/, '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'foto';
  return `${base}_mosaico_${rows}x${cols}.${ext}`;
}
