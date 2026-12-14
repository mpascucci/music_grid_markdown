# Music Grid web app

A static page that draws Music Grid Markdown as you type. No build step and no dependencies: serve this folder, or open `index.html`.

- `tune.js`: chords and the playing order of a tune (`Tune.parseTune`).
- `grid.js`, `grid.css`: the drawn grid (`Grid.parse`, `Grid.render`, `Grid.renderPart`). `grid.js` needs `tune.js`.
- `index.html`, `app.js`, `toolbar.js`, `style.css`: the editor page (`toolbar.js`: a button for each syntax element).

A link can open the editor with a text: `index.html#text=…` or `index.html?text=…` (URL-encoded). The `#` form is better: the text is not sent to the server and can be longer.

To use the renderer in another app, load `grid.css`, then `tune.js` and `grid.js`.

This folder is published on its own as the `app-only` branch:

    git subtree split --prefix=web -b app-only
    git push origin app-only

It implements a part of the syntax of the Python tool in the repository's root, and adds a few things (such as `Tempo:` and `!`).

License: LGPL-3.0, see `LICENSE.txt`.
