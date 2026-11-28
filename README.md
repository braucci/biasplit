# BiaSplit

**Panoramiche in due metà per X.** Si carica una foto e la si divide in due metà da pubblicare affiancate su X: le due immagini, accostate dall'impaginazione del post, ricompongono un'unica veduta panoramica.

▶ **App:** https://braucci.github.io/biasplit/

L'elaborazione avviene interamente nel browser: la foto non viene caricata su alcun server.

## Uso

1. **Scegli una foto** (dal rullino sul telefono; trascinandola o incollandola sul computer).
2. Se serve, imposta il **formato del panorama** e la **compensazione della fessura** (vedi sotto).
3. Tocca **Salva in Foto / Condividi**: su iPhone e iPad il foglio di condivisione offre *Salva 2 immagini*. In alternativa usa i pulsanti di scaricamento, oppure tieni premuta ciascuna immagine nella sezione *Uscita* e scegli *Salva in Foto* (funziona in qualunque browser, Chrome compreso).
4. Su X allega le immagini **in ordine**: prima la `_1_sx`, poi la `_2_dx`.

**Compensazione della fessura.** X separa le due immagini con una sottile fessura (≈ 2 % della larghezza di una metà nell'app per iPad). Con 0 % si ottengono le metà esatte; con un valore pari alla fessura viene eliminata al centro una fascia equivalente, come fa il montante di un parabrezza: le linee che attraversano il taglio restano allineate.

## Installazione sul telefono

Apri l'app in Safari → *Condividi* → *Aggiungi alla schermata Home*. Dopo il primo avvio funziona anche offline.

## Pubblicazione su GitHub Pages

1. Crea il repository `biasplit` su GitHub.
2. *Add file → Upload files* e trascina **il contenuto** della cartella (non la cartella stessa), compresi `.nojekyll` e le sottocartelle.
3. *Settings → Pages → Build and deployment*: sorgente *Deploy from a branch*, ramo `main`, cartella `/ (root)`.
4. Dopo un paio di minuti l'app è raggiungibile all'indirizzo `https://<utente>.github.io/biasplit/`.

## Sviluppo

```bash
npm test                 # test del motore geometrico (Node ≥ 18, nessuna dipendenza)
python3 -m http.server   # poi apri http://localhost:8000 e /test/pixel-check.html
```

Documentazione tecnica completa: [README-progetto.md](README-progetto.md) · Modifiche: [CHANGELOG.md](CHANGELOG.md)

## Licenza

MIT © 2026 B. Raucci
