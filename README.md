# valerio-bosco.github.io

Un bosco in pixel art da esplorare: ogni albero è una mia repo pubblica. https://valerio-bosco.github.io

## Come cresce un albero

- **Altezza**: commit e file.
- **Tronco e muschio**: età della repo.
- **Foglie**: quanto è recente l'ultimo commit.
- **Specie**: linguaggio principale. I frutti indicano il secondo.
- **Oggetto ai piedi**: il tema del progetto.

## Provarlo in locale

Non c'è nulla da compilare:

```sh
python3 -m http.server
```

## Com'è fatto

- `data/forest.json`: progetti, testi e posizioni.
- `assets/sprites.js`: disegna la pixel art. `assets/forest.js`: la scena 3D. `assets/app.js`: dialoghi, cartello e diario.
- `scripts/update-forest.mjs`: aggiorna commit, file e ultimi messaggi. Gira ogni notte con `.github/workflows/grow.yml`.

Per piantare un albero si aggiunge una voce a `repos` in `data/forest.json`, con una `x` libera lungo il sentiero.

Librerie incluse in `assets/vendor`: three.js r160 (MIT), Preact 10.29.8 (MIT) con htm 3.1.1 (Apache-2.0). Font: Alegreya Sans e Grenze Gotisch (OFL 1.1).
