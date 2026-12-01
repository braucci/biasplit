# Changelog

Il formato segue [Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e il versionamento semantico.

## [1.3.0] — 2026-12-01

### Aggiunto
- Modulo **Panorama per X** (già «Dittico per X»): la foto si divide in 2, 3 o 4 immagini affiancate (dittico, trittico, quattro parti), con anteprima, miniature e pulsanti di scaricamento per ciascuna parte.
- Compensazione della fessura generalizzata: fra parti consecutive si eliminano n−1 fasce uguali (differenze di al più 1 px).
- Nomi dei file per posizione: `_1_sx`, `_2_centro`, `_3_dx` (trittico); `_1_sx` … `_4_dx` (quattro parti).
- Avviso sulla griglia classica di X per 3 e 4 immagini.
- Test: trittico e quattro parti nel motore (27 test) e nel controllo a livello di pixel.

### Modificato
- `core.splitParts()` e `render.renderParts()` sostituiscono la logica a due metà; `splitRects()` e `renderHalves()` restano per compatibilità.

## [1.2.1] — 2026-11-29

### Corretto
- Dopo un aggiornamento il browser poteva mostrare la pagina nuova con stili e script della versione precedente (cache di 10 minuti di GitHub Pages più strategia *stale-while-revalidate* del service worker).
  - Versione negli indirizzi di stili e script, con *import map* per i moduli.
  - Service worker «prima la rete», con precache che scavalca la cache HTTP.
  - Ricarica automatica quando entra in funzione una nuova versione (solo avviso se c'è una foto aperta).

### Aggiunto
- `npm run bump -- <versione>`: aggiorna la versione in tutti i file.
- `test/release.test.mjs`: verifica la coerenza della versione, dell'import map e del precache.

## [1.2.0] — 2026-11-29

### Aggiunto
- Modulo **Mosaico**: la foto viene ricomposta come griglia di tessere (da 1×1 a 6×6) stampate separatamente, con fuga, bordi logori, ritaglio imperfetto, ombra, riflessi di resina e variazione tonale; foglio di fondo avorio, bianco, grigio o nero.
- Variante casuale con seme: «Rimescola» cambia bordi e rotazioni; la variante resta memorizzata.
- Garanzia geometrica di non sovrapposizione delle tessere (fattore κ), segnalata nell'anteprima quando la fuga limita la rotazione.
- Schede per scegliere il modulo; la scelta e i parametri restano memorizzati.
- Test del motore del mosaico (`test/mosaic.test.mjs`).

### Modificato
- Servizi comuni (ambiente, messaggi, condivisione, scaricamento) spostati in `js/ui.js`.

## [1.1.0] — 2026-11-28

### Corretto
- Chrome (e gli altri browser) su iPhone/iPad: i pulsanti di scaricamento non producevano file. Su iOS questi browser usano WKWebView, che non scarica i `blob:` URL; ora vi si usano `data:` URL.
- Decodifica più tollerante: un rifiuto di `HTMLImageElement.decode()` non blocca più il caricamento se l'immagine è stata letta.
- Condivisione: chiamata senza titolo, che su iOS può far ignorare i file; messaggio chiaro se il browser non la supporta.

### Aggiunto
- Anteprima a piena risoluzione delle due uscite: su telefono e tablet si salvano anche con pressione prolungata → *Salva in Foto*, in qualunque browser.
- Messaggio specifico per i file HEIC nei browser che non li decodificano (Chrome, Edge, Firefox su computer).
- Diagnostica: toccando il numero di versione si leggono browser, supporto alla condivisione di file e modalità di scaricamento.

## [1.0.0] — 2026-11-28

### Aggiunto
- Divisione di una foto in due metà congruenti (1 · sinistra, 2 · destra) per la pubblicazione affiancata su X.
- Ritaglio opzionale del panorama complessivo (2:1, 16:9, 7:4, 3:2, 4:3, 1:1, 3:4) con posizione regolabile.
- Compensazione della fessura di X (0–6 % della larghezza di una metà): eliminazione di una fascia centrale per mantenere allineate le linee che attraversano il taglio.
- Limite del lato lungo (4096 / 3072 / 2048 / 1600 px) e dell'area del canvas (16,7 MP, vincolo di Safari iOS); riduzione progressiva per passi di fattore ≤ 2.
- Esportazione JPEG (qualità 70–100) o PNG, con indicazione del peso e avviso oltre i 5 MB.
- Salvataggio in Foto tramite foglio di condivisione (Web Share API) e scaricamento diretto dei file.
- Anteprima della sorgente con linee di taglio e dell'impaginazione su X.
- PWA installabile e funzionante offline (manifest, service worker, icone).
- Test del motore geometrico (`npm test`) e controllo a livello di pixel nel browser (`test/pixel-check.html`).
