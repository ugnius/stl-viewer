# STL Viewer

Installable web app (PWA) for previewing `.stl` files (binary and ASCII). No build step.

```
npm install      # only needed to refresh vendored three.js (already copied to public/vendor)
npm start        # http://localhost:8080
```

Features: drag & drop / file picker, multiple files, orbit/pan/zoom, view presets, wireframe, edges, grid, axes, colour, light/dark background, PNG export, model stats (triangles, size, area, volume).

## Open `.stl` on double click

The app declares a `file_handlers` entry for `.stl` in [public/manifest.webmanifest](public/manifest.webmanifest) and consumes files through `launchQueue` ([public/app.js](public/app.js)).

1. Serve over HTTPS (or `localhost`) and open in Chrome / Edge / Opera.
2. Click **Install app** (or use the address-bar install icon).
3. Right-click an `.stl` file → *Open with* → **STL Viewer** (choose "Always"), or accept the browser's prompt on first launch.

Firefox/Safari don't support file handling; use the Open button or drag & drop there.

To deploy elsewhere, host the `public/` folder on any static HTTPS host. `npm run icons` regenerates icons; `npm run samples` writes test STLs to `samples/`.
