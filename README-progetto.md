# BiaSplit — documentazione tecnica

Versione 1.1.0 · © 2026 B. Raucci · Licenza MIT

## 1. Obiettivo

Quando un post di X contiene due immagini, il client le impagina affiancate, con la stessa altezza e una sottile fessura tra loro. Se le due immagini sono le metà sinistra e destra di una stessa foto, l'osservatore ricompone la veduta: si ottiene un effetto panoramico. BiaSplit automatizza la divisione, ne controlla la geometria e produce file conformi ai limiti di X e dei browser mobili.

## 2. Architettura

Applicazione web statica (HTML, CSS, moduli ES), senza dipendenze né fase di compilazione, installabile come PWA.

```
biasplit/
├── index.html              struttura della pagina
├── css/style.css           stile "cockpit"
├── js/core.js              motore geometrico puro (nessun DOM), testabile in Node
├── js/render.js            pipeline canvas: decodifica, estrazione, riduzione, esportazione
├── js/app.js               interfaccia: controlli, anteprime, condivisione, scaricamento
├── sw.js                   service worker (offline)
├── manifest.webmanifest    metadati PWA
├── icons/                  icone SVG e PNG (192, 512, maskable, apple-touch)
└── test/
    ├── core.test.mjs       test del motore (node --test)
    └── pixel-check.html    controllo a livello di pixel nel browser
```

La separazione segue lo schema motore/interfaccia: `core.js` contiene solo aritmetica intera sui rettangoli e verifica i propri invarianti (`checkInvariants`); `render.js` dipende dal canvas ma non dalla pagina; `app.js` è l'unico modulo che conosce il DOM.

## 3. Geometria

Sistema di riferimento: pixel della foto già raddrizzata secondo l'orientamento EXIF (lo applica il browser, `image-orientation: from-image`), origine in alto a sinistra, $x$ verso destra, $y$ verso il basso.

### 3.1 Ritaglio del panorama

Data la sorgente $W \times H$ e il rapporto desiderato $r = w/h$, il ritaglio sottrae materiale lungo un solo asse:

- se $W/H > r$: $\;w = \operatorname{round}(H r)$, $h = H$, $x_0 = \operatorname{round}\big((W-w)\,t\big)$;
- altrimenti: $\;w = W$, $h = \operatorname{round}(W/r)$, $y_0 = \operatorname{round}\big((H-h)\,t\big)$;

con $t \in [0,1]$ posizione normalizzata (0,5 = centrato). In assenza di formato ($r$ nullo) il ritaglio coincide con l'intera immagine.

### 3.2 Divisione e compensazione della fessura

Sia $c$ la larghezza a schermo di ciascuna immagine nel post e $s$ la fessura; si definisce $\rho = s/c$. Sia $h$ la larghezza in pixel di una metà, sicché il fattore di scala a schermo è $k = c/h$.

**Tesi.** Tutte le rette della foto appaiono rettilinee anche attraverso la fessura se e solo se la metà destra inizia a $x_R = h(1+\rho)$, ossia se si elimina al centro una fascia larga

$$w_s = \rho\,h .$$

**Dimostrazione.** Un punto di ascissa $x$ della metà sinistra va a schermo in $X = kx$. Un punto della metà destra va in $X = k(x - x_R) + c + s$, perché quella metà inizia dopo la prima immagine e la fessura. Tutte le rette $y = mx + q$ restano rettilinee a schermo se e solo se le due metà sono rappresentate dalla *stessa* trasformazione affine (per una retta orizzontale, $m = 0$, la condizione è banalmente soddisfatta: è proprio il caso che non rivela l'errore), cioè $X = kx$ anche per la metà destra:

$$k(x - x_R) + c + s = kx \;\Longleftrightarrow\; x_R = \frac{c+s}{k} = h + \frac{s}{k} = h + \rho h .$$

La fascia tra la fine della metà sinistra ($x = h$) e l'inizio della destra misura quindi $x_R - h = \rho h$. $\blacksquare$

Dal vincolo sulla larghezza del ritaglio, $w = 2h + w_s = (2+\rho)\,h$, segue

$$h = \frac{w}{2+\rho}, \qquad w_s = w - 2h .$$

Nel codice $h = \lfloor w/(2+\rho) \rfloor$ e la fascia assorbe il resto intero, così che $2h + w_s = w$ esattamente.

**Senza compensazione** ($x_R = h$) la metà destra risulta traslata a schermo di $s$: una retta inclinata di $\theta$ sull'orizzontale prosegue parallela a sé stessa ma spostata di $s \sin\theta$ in direzione normale. È la differenza tra guardare il paesaggio attraverso un parabrezza con montante centrale (una striscia è nascosta, la geometria resta coerente) e "allargare" il paesaggio inserendo una striscia vuota.

**Esempio numerico.** Nello screenshot di X per iPad usato come riferimento ogni immagine è larga 421 px e la fessura 8 px: $\rho = 8/421 \approx 1{,}9\,\%$. Per una foto larga 1086 px: $h = \lfloor 1086/2{,}019 \rfloor = 537$ px, $w_s = 1086 - 2 \cdot 537 = 12$ px. Con $\rho = 0$ si ottengono invece le metà esatte $543 \times 1448$.

Il valore di $\rho$ dipende dal client (iPhone, iPad, web) e dalla larghezza della colonna; per questo è un parametro regolabile (0–6 %) e non una costante.

## 4. Dimensioni d'uscita

Vincoli considerati:

| Vincolo | Valore | Origine |
|---|---|---|
| Lato lungo | 4096 px (o 3072 / 2048 / 1600) | oltre, X ricampiona lato server |
| Area canvas | 16 777 216 px (4096²) | Safari iOS restituisce un canvas vuoto oltre questo limite |
| Peso file | 5 MB | limite di X per le foto |

Fattore di scala di una metà $w \times h$:

$$\sigma = \min\!\left(1,\; \frac{L}{\max(w,h)},\; \sqrt{\frac{A_{\max}}{w\,h}}\right),$$

con arrotondamento per difetto delle dimensioni: i limiti non possono essere superati e l'immagine non viene mai ingrandita. Le due metà, congruenti per costruzione, hanno dimensioni d'uscita identiche. Il peso non è prevedibile a priori: viene misurato dopo l'esportazione e segnalato se supera i 5 MB.

Esempio: foto da 48 MP ($8064 \times 6048$) → metà $4032 \times 6048$ → $\sigma = 4096/6048 \approx 0{,}677$ → uscita $2730 \times 4096$.

## 5. Ricampionamento

Il filtro bilineare del canvas campiona un intorno $2 \times 2$ per ogni pixel di destinazione: con un fattore di riduzione superiore a 2 alcuni pixel della sorgente non contribuiscono affatto, con conseguente aliasing (moiré su trame fini, scalettature sulle linee). `render.js` riduce quindi per passi successivi di fattore $\le 2$ (`downscaleSteps`), come una piramide di mipmap; i passi intermedi che supererebbero l'area massima vengono saltati. Quando non c'è riduzione la copia avviene con `imageSmoothingEnabled = false`, cioè pixel per pixel.

## 6. Colore e metadati

L'esportazione avviene da un canvas sRGB. I metadati EXIF non vengono copiati: in particolare viene rimossa la posizione GPS. L'orientamento è già applicato ai pixel, quindi l'assenza del tag non causa rotazioni.

## 7. Salvataggio

- **Web Share API (livello 2)**: `navigator.share({ files })` con i due file nell'ordine 1, 2. Su iOS/iPadOS il foglio di condivisione propone *Salva 2 immagini* (rullino) oppure l'invio diretto ad altre app. La chiamata deve avvenire durante un gesto dell'utente: per questo i file vengono generati in anticipo, 350 ms dopo l'ultima modifica dei parametri, e il pulsante si abilita solo a generazione conclusa.
- **Scaricamento**: collegamento `<a download>` a un `blob:` URL. Fa eccezione iOS/iPadOS: lì tutti i browser diversi da Safari (Chrome, Firefox, Edge…) sono costruiti su WKWebView, che non scarica i `blob:` URL ma accetta i `data:` URL. L'app li riconosce (stringa `CriOS`/`FxiOS`/`EdgiOS` o oggetti iniettati `__gCrWeb`, `__firefox__`) e usa per loro i `data:` URL.
- **Pressione prolungata**: le due uscite sono mostrate a piena risoluzione; su iOS la sorgente delle immagini è un `data:` URL, così *Salva in Foto* funziona in qualunque browser. È il percorso più robusto quando la condivisione di file non è disponibile.
- **Diagnostica**: toccando il numero di versione compare un riepilogo (browser, condivisione di file sì/no, modalità di scaricamento), utile per segnalare un malfunzionamento.

Nomi dei file: `<nome>_1_sx.<ext>` e `<nome>_2_dx.<ext>`, con il nome ripulito da spazi, accenti e simboli.

## 8. PWA e funzionamento offline

Il service worker precarica l'app all'installazione e serve poi le risorse con strategia *stale-while-revalidate* (risposta immediata dalla cache, aggiornamento in background); i font di Google sono memorizzati alla prima visita. Tutti i percorsi sono relativi, quindi l'app funziona in qualunque sottocartella di GitHub Pages.

**Procedura di rilascio**: aggiornare la versione in `js/core.js` (`VERSION`), `sw.js` (`CACHE`), `package.json`, e aggiungere la voce in `CHANGELOG.md`.

## 9. Verifica

- `npm test`: 11 test del motore, tra cui il caso reale $1086 \times 1448 \to 2 \times (543 \times 1448)$, la relazione $w_s \approx \rho h$, i limiti d'uscita e un test di proprietà su 20 000 configurazioni casuali (dimensioni, formato, posizione, $\rho$, lato lungo) che verifica gli invarianti: metà congruenti e contigue alla fascia, ritaglio interno all'immagine, nessun ingrandimento, area entro il limite iOS, rapporto d'aspetto conservato entro l'arrotondamento.
- `test/pixel-check.html` (da aprire tramite server locale): esegue la pipeline reale su un'immagine sintetica $1001 \times 777$ e confronta le uscite PNG con la sorgente. Nei casi senza riduzione (metà esatte, $\rho = 3\,\%$, ritaglio 16:9 con $\rho = 2\,\%$, ritaglio 3:4) richiede zero differenze su tutti i canali; verifica inoltre la riduzione a 300 px (conservazione del colore medio) e l'esportazione JPEG (PSNR > 30 dB).

## 10. Compatibilità

| Ambiente | Caricamento | Condivisione file | Scaricamento | Pressione prolungata |
|---|---|---|---|---|
| Safari iOS/iPadOS ≥ 15 | JPEG, PNG, HEIC | sì | `blob:` | sì |
| Chrome/Firefox/Edge su iOS | JPEG, PNG, HEIC | dipende dalla versione | `data:` | sì |
| Chrome/Edge su computer | JPEG, PNG, WebP (no HEIC) | Windows, ChromeOS, macOS recenti | `blob:` | — |
| Safari su macOS | JPEG, PNG, HEIC | sì | `blob:` | — |

Dove la condivisione di file non è disponibile il pulsante relativo non compare. I file HEIC sono decodificati solo dai motori Apple; altrove l'app lo segnala e conviene esportarli in JPEG. Una conversione HEIC nel browser (libheif compilata in WebAssembly) è stata provata e scartata nella 1.1.0: la libreria disponibile interpretava come *limited range* i file *full range*, aumentando il contrasto di circa il 16 % (PSNR 26,7 dB rispetto alla decodifica di riferimento).

## 11. Note sull'impaginazione di X

L'impaginazione dipende dal client: nell'app per iPad le due metà sono mostrate per intero, alla loro proporzione; altri client possono ritagliarle. Per un risultato più prevedibile si può usare il formato 7:4, che dà metà 7:8, proporzione comunemente indicata per le coppie di immagini su X.
