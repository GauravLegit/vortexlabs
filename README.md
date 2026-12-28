# vortexlabs.bond

The website of VortexLabs. GitHub Pages serves it from the `main` branch.

**To change anything, open https://vortexlabs.bond/admin.** No code needed.

| File | What it is |
|---|---|
| `content.json` | All text, projects, services and reviews |
| `media/` | Pictures |
| `assets/render.js` | Turns `content.json` into the pages |
| `assets/site.css`, `assets/site.js` | How the website looks and works |
| `admin.html`, `assets/admin.*` | The editing page |

`index.html` and the project pages are made from `content.json`, so don't edit them by hand.
After editing `content.json` or `render.js` directly, run `node build.mjs`.
