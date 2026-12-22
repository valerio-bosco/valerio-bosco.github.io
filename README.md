# valerio-bosco.github.io

A pixel art forest to explore: every tree is one of my public repos. https://valerio-bosco.github.io

"Bosco" is Italian for "forest".

## How a tree grows

- **Height**: commits and files.
- **Trunk and moss**: age of the repo.
- **Leaves**: how recent the last commit is.
- **Species**: main language. The fruit shows the second one.
- **Object at its foot**: what the project is about.

## Run it locally

There is nothing to build:

```sh
python3 -m http.server
```

## How it works

- `data/forest.json`: projects, texts and positions.
- `assets/sprites.js` draws the pixel art, `assets/forest.js` is the 3D scene, `assets/app.js` has the dialogues, the sign and the journal.
- `scripts/update-forest.mjs` updates commits, files and latest messages. It runs every night through `.github/workflows/grow.yml`.

To plant a tree, add an entry to `repos` in `data/forest.json`, with a free `x` along the path.

Libraries in `assets/vendor`: three.js r160 (MIT), Preact 10.29.8 (MIT) with htm 3.1.1 (Apache-2.0). Fonts: Alegreya Sans and Grenze Gotisch (OFL 1.1).
