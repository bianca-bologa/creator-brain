# Notes for coding agents

Creator Brain is a **clickable prototype** of the product in `prd.md`, built to iterate fast on flows and screens before the real implementation. `spec.md` lists its screens (S-xx), flows (F-xx) and requirements (R-xx). `README.md` says what works and what is simulated.

## Run

```sh
cd prototype && python3 -m http.server 8765   # open http://localhost:8765
```

No build step, no dependencies, no network. Plain HTML, CSS and JavaScript: classic `<script>` files, not ES modules, so the app also opens from disk.

## How it is put together

- `js/app.js`: hash router, sidebar shell, `Jobs` (async AI calls with loading/error states), `Theme`, and shared view helpers `V`. Every screen is `Views.<route> = (parts, query) => ({ title, html, mount(root) })`; `App.render()` re-renders the whole screen.
- `js/views-*.js`: the screens. `setup` covers welcome, onboarding, strategy, dashboard, projects and settings; `brand` covers Looks and the Look builder; `content` covers studio, new content, story, angles, generated content, editor, preview and export; `plan` covers the Phase 2 previews.
- `js/render.js`: the **one** canvas renderer, used for both preview and export, so what you see is what you download. It draws the untouched photo, then the text layers. It also holds the legibility logic and the ZIP writer.
- `js/data.js`: font library, font pairings, palettes, text styles ("treatments"), starter looks, formats, procedural sample photos, and the fictional demo creator.
- `js/ai.js`: **mock AI**. It builds structured output from the creator's inputs; no model is called. Keep the function signatures: they are the contract a real server-side LLM call would fulfil. Never put API keys in the frontend.
- `js/store.js`: state in localStorage (`creatorBrain.v1`), media blobs in IndexedDB. Original photos are never modified.
- `js/speech.js`: adds a mic button to every text field after each render (Web Speech API).
- `js/util.js`: escaping (`U.esc`; always escape user text in templates), form field helpers, toasts.

## Naming

A post style is called a **Look** in the UI. In code it is still `designSystems` / `dsId` / `ds`.

## Conventions

- Keep it dependency-free and offline.
- Sample data is fictional ("Maya Lind"); do not add real personal data.
- Check light and dark themes and a 390 px wide screen after UI changes.
