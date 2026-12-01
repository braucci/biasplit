# BiaSplit — documentazione tecnica

Versione 1.3.0 · © 2026 B. Raucci · Licenza MIT

## 1. Obiettivo

Quando un post di X contiene due immagini, il client le impagina affiancate, con la stessa altezza e una sottile fessura tra loro. Se le due immagini sono le metà sinistra e destra di una stessa foto, l'osservatore ricompone la veduta: si ottiene un effetto panoramico. BiaSplit automatizza la divisione, ne controlla la geometria e produce file conformi ai limiti di X e dei browser mobili.

Dalla versione 1.2.0 un secondo modulo, **Mosaico**, ricompone la foto come una griglia di tessere stampate separatamente e accostate, con bordi logori e ritagli imperfetti (§ 12).

## 2. Architettura

Applicazione web statica (HTML, CSS, moduli ES), senza dipendenze né fase di compilazione, installabile come PWA.

```
biasplit/
├── index.html              struttura della pagina
├── css/style.css           stile "cockpit"
├── js/core.js              dittico: motore geometrico puro (nessun DOM), testabile in Node
├── js/render.js            pipeline canvas: decodifica, estrazione, riduzione, esportazione
├── js/app.js               caricamento della foto, schede dei moduli, interfaccia del dittico
├── js/ui.js                servizi comuni: ambiente, messaggi, condivisione, scaricamento
├── js/mosaic.js            mosaico: motore puro (impaginazione, rumore, profili di bordo)
├── js/mosaic-render.js     mosaico: disegno delle tessere su canvas
├── js/mosaic-ui.js         mosaico: controlli, anteprima, generazione
├── sw.js                   service worker (offline, «prima la rete»)
├── tools/bump-version.mjs  aggiorna la versione in tutti i file
├── manifest.webmanifest    metadati PWA
├── icons/                  icone SVG e PNG (192, 512, maskable, apple-touch)
└── test/
    ├── core.test.mjs       test del motore del dittico (node --test)
    ├── mosaic.test.mjs     test del motore del mosaico (node --test)
    ├── release.test.mjs    coerenza della versione fra i file
    └── pixel-check.html    controllo a livello di pixel nel browser
```

La separazione segue lo schema motore/interfaccia: `core.js` e `mosaic.js` contengono solo aritmetica e verificano i propri invarianti (`checkInvariants`, `checkMosaicLayout`); `render.js` e `mosaic-render.js` dipendono dal canvas ma non dalla pagina; `app.js`, `ui.js` e `mosaic-ui.js` sono gli unici moduli che conoscono il DOM.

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

**Generalizzazione a $n$ parti (trittico, quattro parti).** Il ragionamento si applica a ogni coppia di immagini consecutive: la parte $k$-esima ($k = 0,\dots,n-1$) deve iniziare a $x_k = k\,h(1+\rho)$, cioè fra due parti consecutive va eliminata una fascia $\rho h$. Dal vincolo $w = n\,h + (n-1)\,\rho h$:

$$h = \frac{w}{n + (n-1)\,\rho}.$$

Con aritmetica intera $h = \lfloor w/(n+(n-1)\rho) \rfloor$; il resto $r = w - n h$ si ripartisce fra le $n-1$ fasce come $\lfloor r(k+1)/(n-1) \rfloor - \lfloor r k/(n-1) \rfloor$, che sommano esattamente a $r$ e differiscono di al più 1 px. Esempio: trittico da una foto larga 4032 px con $\rho = 2\,\%$ → $h = \lfloor 4032/3{,}04 \rfloor = 1326$ px, fasce di 27 px ciascuna.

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

Nomi dei file, nell'ordine di pubblicazione: `<nome>_1_sx`, `<nome>_2_dx` (dittico); `_1_sx`, `_2_centro`, `_3_dx` (trittico); `_1_sx`, `_2_centro-sx`, `_3_centro-dx`, `_4_dx` (quattro parti); il nome è ripulito da spazi, accenti e simboli.

## 8. PWA e funzionamento offline

Tutti i percorsi sono relativi, quindi l'app funziona in qualunque sottocartella di GitHub Pages.

**Il problema degli aggiornamenti.** GitHub Pages serve ogni file con `Cache-Control: max-age=600`: per 10 minuti il browser può riusare la propria copia senza interpellare il server. Fino alla 1.2.0 il service worker usava *stale-while-revalidate* e precaricava passando per quella cache HTTP: subito dopo un rilascio si poteva così ottenere la pagina nuova con stili e script vecchi. Il difetto è stato riprodotto con un banco di prova (server con la stessa intestazione, rilascio simulato) e risolto su tre livelli:

1. **Versione negli indirizzi.** `index.html` richiede `css/style.css?v=<versione>` e `js/app.js?v=<versione>`; una *import map* rimappa ogni modulo (`./js/core.js` → `./js/core.js?v=<versione>`), così anche gli `import` interni cambiano indirizzo a ogni rilascio. Un indirizzo nuovo non può essere servito da nessuna cache vecchia, nemmeno da quella in memoria della scheda già aperta. I browser senza import map (Safari < 16.4) caricano i moduli senza versione: l'app funziona, senza questa garanzia.
2. **Service worker «prima la rete».** Con connessione, ogni file è rivalidato con il server (`cache: 'no-cache'`, risposta 304 leggera se invariato); la copia locale serve offline o se la rete non risponde entro 4 s. Il precache usa `cache: 'reload'` e scavalca la cache HTTP. Le chiavi della cache ignorano la query `?v=`, quindi l'app funziona offline anche con gli indirizzi versionati.
3. **Ricarica automatica.** Quando un nuovo service worker prende il controllo (`controllerchange`) la pagina si ricarica una volta; se c'è una foto aperta compare solo un avviso, per non perdere il lavoro.

Esito del banco di prova dopo un rilascio: con il vecchio service worker la versione restava la precedente anche dopo più ricariche; con quello nuovo nuova scheda, prima ricarica e funzionamento offline mostrano tutti la versione corretta.

**Procedura di rilascio**: `npm run bump -- <versione>` aggiorna la versione in `js/core.js`, `sw.js`, `package.json`, `index.html` (tutti i `?v=`) e in questo documento; poi si aggiunge la voce in `CHANGELOG.md` e si esegue `npm test`, che verifica la coerenza (`test/release.test.mjs`: stessa versione ovunque, ogni modulo di `js/` presente nell'import map e nel precache).

## 9. Verifica

- `npm test`: 27 test (3 di coerenza del rilascio, § 8). Per il panorama, 14 test del motore, tra cui il caso reale $1086 \times 1448 \to 2 \times (543 \times 1448)$, il trittico $1086 \times 1448 \to 3 \times (362 \times 1448)$, la ripartizione uniforme delle fasce con 4 parti, la relazione $w_s \approx \rho h$, i limiti d'uscita e un test di proprietà su 20 000 configurazioni casuali (dimensioni, formato, posizione, $\rho$, lato lungo) (con 2, 3 o 4 parti) che verifica gli invarianti: parti congruenti e contigue alle fasce, fasce uniformi, ritaglio interno all'immagine, nessun ingrandimento, area entro il limite iOS, rapporto d'aspetto conservato entro l'arrotondamento.
- `test/pixel-check.html` (da aprire tramite server locale): esegue la pipeline reale su un'immagine sintetica $1001 \times 777$ e confronta le uscite PNG con la sorgente. Nei casi senza riduzione (metà esatte, $\rho = 3\,\%$, ritaglio 16:9 con $\rho = 2\,\%$, ritaglio 3:4, trittico con e senza fessura, quattro parti con $\rho = 4\,\%$) richiede zero differenze su tutti i canali; verifica inoltre la riduzione a 300 px (conservazione del colore medio) e l'esportazione JPEG (PSNR > 30 dB).

## 10. Compatibilità

| Ambiente | Caricamento | Condivisione file | Scaricamento | Pressione prolungata |
|---|---|---|---|---|
| Safari iOS/iPadOS ≥ 15 | JPEG, PNG, HEIC | sì | `blob:` | sì |
| Chrome/Firefox/Edge su iOS | JPEG, PNG, HEIC | dipende dalla versione | `data:` | sì |
| Chrome/Edge su computer | JPEG, PNG, WebP (no HEIC) | Windows, ChromeOS, macOS recenti | `blob:` | — |
| Safari su macOS | JPEG, PNG, HEIC | sì | `blob:` | — |

Dove la condivisione di file non è disponibile il pulsante relativo non compare. I file HEIC sono decodificati solo dai motori Apple; altrove l'app lo segnala e conviene esportarli in JPEG. Una conversione HEIC nel browser (libheif compilata in WebAssembly) è stata provata e scartata nella 1.1.0: la libreria disponibile interpretava come *limited range* i file *full range*, aumentando il contrasto di circa il 16 % (PSNR 26,7 dB rispetto alla decodifica di riferimento).

## 11. Note sull'impaginazione di X

L'impaginazione dipende dal client: nell'app per iPad le immagini sono mostrate per intero e affiancate, alla loro proporzione; i client con la griglia classica le ritagliano (due affiancate a 7:8; tre come una grande e due piccole; quattro in una griglia 2×2). Con la griglia classica l'effetto panoramico si ricompone solo con due immagini: per questo l'app segnala il caso quando se ne scelgono 3 o 4. Per un risultato più prevedibile si può usare il formato 7:4, che dà metà 7:8, proporzione comunemente indicata per le coppie di immagini su X.

## 12. Modulo Mosaico

### 12.1 Impaginazione

Unità normalizzate: la griglia ha larghezza 1 e altezza $H/W$, cioè la stessa proporzione della foto, che la riempie senza ritagli. Con $n_c$ colonne, $n_r$ righe e fuga relativa $\gamma$ (percentuale della larghezza nominale di una tessera):

$$g = \gamma\,\frac{1}{n_c}, \qquad t_w = \frac{1-(n_c-1)\,g}{n_c}, \qquad t_h = \frac{H/W-(n_r-1)\,g}{n_r}.$$

La foto copre l'intera griglia, fughe comprese: ogni tessera mostra la porzione che le sta sotto, come le luci di una finestra divisa da montanti. Il margine del foglio non scende sotto $g$. Il fattore di scala in pixel rispetta gli stessi vincoli del dittico (lato lungo, area canvas di iOS, nessun ingrandimento) e viene ricalcolato sulle dimensioni intere del foglio, così il contenuto non ne esce mai per arrotondamento.

### 12.2 Taglio imperfetto senza sovrapposizioni

Ogni tessera è un pezzo rigido: ruota di $\theta$ attorno al proprio centro e trasla di $\boldsymbol\delta$, con $|\theta| \le \theta_{\max}$ e $|\boldsymbol\delta| \le \delta_{\max}$, estratti da un generatore pseudo-casuale con seme (stessa variante → stesso risultato, in anteprima e nel file).

**Tesi.** Se $\;2r\sin(\theta_{\max}/2) + \delta_{\max} \le g/2$, con $r$ semidiagonale della tessera, due tessere non si sovrappongono mai.

**Dimostrazione.** Un punto a distanza $\rho \le r$ dal centro, ruotato di $\theta$, descrive una corda lunga $2\rho\sin(|\theta|/2) \le 2r\sin(\theta_{\max}/2)$; la traslazione aggiunge al più $\delta_{\max}$. Per l'ipotesi ogni punto si sposta al più di $g/2$, quindi ogni tessera resta nel proprio rettangolo nominale dilatato di $g/2$. I rettangoli nominali di due tessere adiacenti distano $g$: i dilatati possono avere in comune al più il lato mediano della fuga, che ha area nulla. $\blacksquare$

Il cursore «Irregolarità» chiede $\theta_{\max} = j \cdot 1{,}2^\circ$ e $\delta_{\max} = j \cdot 0{,}8\,\%$ del lato minore ($j \in [0,1]$); se la condizione non è soddisfatta entrambi vengono scalati di $\kappa = \min\!\big(1,\,(g/2)/(2r\sin(\theta_{\max}/2)+\delta_{\max})\big)$. L'anteprima segnala quando la fuga limita la rotazione. Esempio: griglia 3×3 su foto 3:4, fuga 2,5 % → $g/2 \approx 0{,}0042$, $r \approx 0{,}274$: la rotazione ammessa senza traslazione è circa $0{,}87^\circ$.

### 12.3 Bordi logori

Il bordo è descritto da due funzioni dell'ascissa curvilinea normalizzata $u \in [0,1)$ lungo il perimetro (rettangolo con angoli arrotondati a raggi casuali), misurate verso l'interno in frazioni del lato minore:

- $d_o(u)$, bordo del **supporto di carta**: $d_o = a_o\,\tfrac{1}{2}\big(1+f_o(u)\big)$, con $0 \le d_o \le a_o$;
- $d_i(u)$, bordo della **stampa**: $d_i = d_o + b + a_i\,\tfrac12\big(1+f_i(u)\big) + \sum_k c_k(u)$, quindi $d_i > d_o$: tra i due resta sempre una fascia di carta.

$f_o$ e $f_i$ sono moti browniani frazionari (fBm): somme di ottave di rumore di valore a frequenza doppia e ampiezza ridotta (fattore 0,5 per la carta, 0,62 per la stampa, più ruvida). Il rumore è **periodico**: i nodi sono indicizzati modulo $n$, così il contorno si chiude senza gradino in $u = 0 \equiv 1$; l'interpolazione con la smootherstep $6t^5-15t^4+10t^3$ garantisce continuità di derivata prima e seconda. I termini $c_k$ sono i «morsi» dove la stampa si è staccata: campane $(1-t^2)^2$ centrate in posizioni casuali. Ampiezze, base e numero dei morsi crescono linearmente con l'usura.

### 12.4 Strati di una tessera

1. ombra portata (sfocatura e scostamento proporzionali al lato della tessera) e supporto di carta;
2. stampa della foto ritagliata da $d_i$, con variazione tonale propria della tessera e alone scuro lungo il bordo;
3. sfrangiatura: filo chiaro sul bordo della stampa, fibre corte (graffi chiari verso l'interno, sbavature tenui verso la carta), residui di stampa sulla fascia di carta;
4. riflessi di resina: gradienti radiali e una banda diagonale in fusione *screen*;
5. su tutto il foglio, una grana uniforme in fusione *overlay*.

Tutte le lunghezze sono proporzionali alla tessera, quindi l'anteprima (lato 1100 px, dalla copia ridotta della foto) e il file finale coincidono a meno della risoluzione. Si usano solo funzioni del canvas disponibili anche su Safari iOS (niente `ctx.filter`), e il rettangolo sorgente di `drawImage` è sempre limitato all'immagine, perché Safari non disegna nulla quando ne esce.

### 12.5 Verifica

`test/mosaic.test.mjs` (10 test): impaginazione del caso 3×3 su foto 3:4, assenza di ingrandimento, determinismo del seme, riduzione di $\kappa$ con fughe strette, errore esplicito per griglie impossibili, test di proprietà su 3000 configurazioni casuali (nessuna tessera oltre la mezza fuga né fuori dal foglio, area entro il limite iOS), profili di bordo ($0 \le d_o < d_i$, chiusura in $u = 0 \equiv 1$), perimetro arrotondato (lunghezza esatta, normali unitarie e interne). Prova completa nel browser: foto 1086×1448 → mosaico 1162×1524; foto da 48 MP → 4096×3123 in circa 2 s su un processore da computer.
