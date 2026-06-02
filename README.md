# Color Synonym Graph

Static web app for exploring the color synonym dataset in `data/color-synonyms.json`.

Search now runs through a path-first translator:

- Personal Shape input context
- graph path discovery
- ranked color landing
- existing evocative names from the landed family

Theory notes:

- `docs/white-light-filter-theme.md` defines the upstream white light, filter, and theme layer.
- `docs/alignment-cross-domain-bridges.md` connects the color-climate anchors through myth, history, science, and arts.

## Run Locally

From this folder, start any static file server and open the printed URL:

```powershell
npx serve .
```

or:

```powershell
python -m http.server 4173
```

Then open `http://localhost:4173`.

Opening `index.html` directly may not load the JSON because browsers often block `fetch()` from local files.

## Put Online

This site is static. Host the whole folder with any static hosting service:

- GitHub Pages
- Netlify
- Vercel
- Cloudflare Pages

The required public files are:

- `index.html`
- `styles.css`
- `app.js`
- `data/color-synonyms.json`

No build step is required.
