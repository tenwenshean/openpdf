# OpenPDF — free, private PDF editor

Edit, sign, merge, split, organize and watermark PDFs **right in your browser**.
No sign-up, no uploads, no tracking. Works on desktop and phone.

## Features
- **Edit & Sign** — add text (any language, incl. 中文), draw / type / upload a signature in any ink colour, place images, white-out areas, undo, zoom
- **Merge** — combine many PDFs, drag to reorder
- **Split** — extract selected pages, split by ranges (`1-3, 4-6`), every N pages, or one file per page (ZIP)
- **Organize** — reorder, rotate and delete pages
- **Watermark** — text or logo; centre, tiled, top or bottom; opacity, angle, colour, page selection
- Drag-and-drop **or** click to upload; responsive mobile layout with bottom tool dock

## Privacy
- 100% client-side: files are read into browser memory with `pdf.js` + `pdf-lib` and never sent to any server.
- No accounts, cookies, analytics, localStorage or third-party requests (fonts are self-hosted).
- Strict Content-Security-Policy (`vercel.json`) blocks the page from talking to any other host.
- "Clear all files", closing or refreshing the tab wipes everything.
- Optional **Remove hidden metadata** (author, title, etc.) on export.
- Optional **Permanently erase what's under white-out**: rasterizes those pages so covered text is truly removed, not just hidden.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs to dist/
```

## Deploy to Vercel
1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project → Import** the repo. Framework is auto-detected as **Vite** (build `npm run build`, output `dist`).
3. Optional env vars (see `.env.example`): `VITE_REPO_URL`, `VITE_APP_NAME`. **No API keys are needed.**
4. Deploy — you'll get a free `*.vercel.app` domain.

## Tech
React 18 · Vite · [pdf-lib](https://pdf-lib.js.org) (writing) · [pdf.js](https://mozilla.github.io/pdf.js/) (rendering) · fflate (ZIP)

## Limitations
- Password-protected PDFs must be unlocked first.
- Existing PDF text can't be retyped in place; use white-out + text to replace it.
- Text in Latin scripts is saved as real (selectable) PDF text; other scripts (e.g. Chinese) are embedded as sharp images.

MIT licensed.
