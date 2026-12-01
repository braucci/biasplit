# BiaSplit

**Dittici, trittici e mosaici per X.** Da una sola foto, due moduli:

- **Panorama per X** — la foto viene divisa in 2, 3 o 4 immagini (dittico, trittico, quattro parti) da pubblicare affiancate su X: accostate dall'impaginazione del post, ricompongono un'unica veduta panoramica.
- **Mosaico** — la foto viene ricomposta come una griglia di tessere (3×3 o a scelta) stampate separatamente e accostate, con bordi logori, ritagli imperfetti, ombra e riflessi di resina.

▶ **App:** https://braucci.github.io/biasplit/

L'elaborazione avviene interamente nel browser: la foto non viene caricata su alcun server.

## Uso

1. **Scegli una foto** (dal rullino sul telefono; trascinandola o incollandola sul computer).
2. Scegli il **numero di immagini** (2, 3 o 4) e, se serve, il **formato del panorama** e la **compensazione della fessura** (vedi sotto).
3. Tocca **Salva in Foto / Condividi**: su iPhone e iPad il foglio di condivisione offre *Salva 2 immagini*. In alternativa usa i pulsanti di scaricamento, oppure tieni premuta ciascuna immagine nella sezione *Uscita* e scegli *Salva in Foto* (funziona in qualunque browser, Chrome compreso).
4. Su X allega le immagini **in ordine**: `_1_sx`, poi (nel trittico) `_2_centro`, infine `_dx`.

Con 3 o 4 immagini l'effetto riesce nei client che le mostrano affiancate (come l'app per iPad); quelli con la griglia classica le dispongono una grande e due piccole, o 2×2.

**Mosaico.** Scegli righe e colonne, poi regola fuga, usura dei bordi, irregolarità del taglio, ombra, riflessi e variazione tonale; «Rimescola» genera una nuova variante di bordi e rotazioni. Il risultato è un'unica immagine da salvare o condividere.

**Compensazione della fessura.** X separa le due immagini con una sottile fessura (≈ 2 % della larghezza di una metà nell'app per iPad). Con 0 % si ottengono le metà esatte; con un valore pari alla fessura viene eliminata al centro una fascia equivalente, come fa il montante di un parabrezza: le linee che attraversano il taglio restano allineate.

## Installazione sul telefono

Apri l'app in Safari → *Condividi* → *Aggiungi alla schermata Home*. Dopo il primo avvio funziona anche offline.

## Pubblicazione su GitHub Pages

1. Crea il repository `biasplit` su GitHub.
2. *Add file → Upload files* e trascina **il contenuto** della cartella (non la cartella stessa), compresi `.nojekyll` e le sottocartelle.
3. *Settings → Pages → Build and deployment*: sorgente *Deploy from a branch*, ramo `main`, cartella `/ (root)`.
4. Dopo un paio di minuti l'app è raggiungibile all'indirizzo `https://<utente>.github.io/biasplit/`.

Il file `.nojekyll` è nascosto nel Finder (⌘⇧. per mostrarlo): se non viene caricato non succede nulla di grave, GitHub elabora il sito con Jekyll senza alterare i file dell'app.

## Sviluppo

```bash
npm test                 # test dei motori e coerenza del rilascio (Node ≥ 18, nessuna dipendenza)
npm run bump -- 1.3.0    # nuova versione in tutti i file
python3 -m http.server   # poi apri http://localhost:8000 e /test/pixel-check.html
```

Documentazione tecnica completa: [README-progetto.md](README-progetto.md) · Modifiche: [CHANGELOG.md](CHANGELOG.md)

## Licenza

MIT © 2026 B. Raucci
