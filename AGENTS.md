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

## Languages (i18n)

- `js/i18n.js` loads first. `L('key', params)` returns plain text; `LH('key', params)` returns HTML with params escaped (the dictionary string itself is trusted markup). `I18n.date/num/weekdays` format for the active locale; `I18n.set(code)` saves the choice and re-renders. Romanian is the default; there is no browser detection.
- Dictionaries: `js/i18n/ro.js` and `js/i18n/en.js`. A value is a string with `{param}`s, a plural object (`{ one, few, other }`, picked by `params.n`), or an array/object for data (demo creator, sample story, idea lists). Missing keys fall back to English and warn once in the console on localhost.
- Never hard-code user-facing text: add a key to **both** dictionaries, then run `node scripts/i18n-check.js` (it must print OK).
- Store ids, not labels (look categories, strategy section changes, insight kinds). Data names (fonts categories, pairings, palettes, styles, starter looks, formats) are getters that read the dictionary.
- The mock AI writes in `I18n.lang` and stamps generated content with `lang`. A real server call must send the language and ask the model to write natively in it, not translate.
- Romanian is written **without diacritics** (product decision): a not ă/â, i not î, s not ș, t not ț, in the UI and in everything the mock AI writes. `i18n-check` enforces it for `ro.js`. Text the user types is kept exactly as written, and fonts must still render diacritics for it. Romanian quotes „…”; informal "tu".
- Add a language: copy `en.js` to `xx.js`, call `I18n.add('xx', { name, locale, speech }, {...})`, list its plural forms in `scripts/i18n-check.js`, and add the `<script>` tag to `index.html`. Check that the fonts cover its letters.

## Naming

A post style is called a **Look** in the UI. In code it is still `designSystems` / `dsId` / `ds`.

## Conventions

- Keep it dependency-free and offline.
- Sample data is fictional ("Ilinca Pavel" in Romanian, "Maya Lind" in English); do not add real personal data.
- Check light and dark themes, both languages, and a 390 px wide screen after UI changes (Romanian strings run longer).
