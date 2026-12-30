# Creator Brain

The product is described in `prd.md`; screens and flows are in `spec.md`. The repository has three parts:

| Folder | What | Docs |
| --- | --- | --- |
| `prototype/` | Clickable, dependency-free prototype: the design sandbox (also on GitHub Pages). | below |
| `web/` | The real app: Next.js + Supabase (EU) on Vercel, mobile-web first. Being built in steps; step 1 has sign-in, the shell, the database with RLS and the AI job queue. | `web/README.md` |
| `worker/` | Runs AI jobs on the always-on Mac with the `claude` CLI and the Claude subscription. Outbound connections only. | `worker/README.md` |

## Prototype (`prototype/`)

A working prototype of the PRD (`prd.md`) for fast iteration before the real build. The screen and requirement map is in `spec.md`.

## Run it

```sh
cd prototype
python3 -m http.server 8765
# open http://localhost:8765
```

Opening `prototype/index.html` directly also works in Chrome. No build step, no dependencies, no network.

Quickest tour: **Explore with a demo creator** on the welcome screen, then **Create new content → Use 5 sample photos → Fill with the sample story**.

## What works

The whole Phase 1 journey, end to end (PRD §15):

- Projects and the 6-step onboarding, with validation, autosave, back and forward, AI follow-up questions, and several projects kept apart.
- Creator strategy: 14 sections, **You said** facts kept apart from **AI hypothesis**, a goal check with the growth arithmetic and no promises, editing each section, approval, and version history.
- **Looks** (formerly "design systems"): a look is a font pairing, a colour palette, a text style and a layout. Brand identity lists *Your looks* and 14 *Starter looks*.
- **Look builder**: 17 font pairings or any of ~50 fonts (by category, with search), 14 palettes or custom colours, colours taken from a photo, 9 text styles, a contrast check, a live preview on your own photos, "Try combinations" grids, and Shuffle with locks.
- **Voice input**: a mic button on every text field (Web Speech API, in the project language or one set in Settings). In Chrome and Edge the audio goes to Google or Microsoft to be transcribed.
- **Languages**: Romanian (default on first visit) and English, picked in Settings, the sidebar footer, the phone "More" sheet, and the welcome and onboarding pages. Everything follows the choice: the UI, toasts, dates (`30 decembrie 2026`, weeks start on Monday), numbers (`1.234`), plurals (`20 de postari`; Romanian is written without diacritics), voice input (ro-RO / en-GB), export file names, and everything the mock AI writes (strategy, angles, hooks, slide text, captions, hashtags, ideas, insights). The demo creator is Romanian in Romanian (Ilinca Pavel, fictional) and English in English (Maya Lind, fictional). Content already created keeps the language it was written in; the app says so and offers to regenerate.
- **Theme**: System, Light or Dark, from the sidebar, Settings, or the welcome and onboarding pages.
- **Phones** (below 900 px wide): a top bar (project, theme, settings) and a bottom tab bar (Home, Studio, Create, Looks, Calendar, More) replace the sidebar. In the editor and the Look builder the post stays pinned at the top with the controls in tabs below it. The preview and editor slides swipe, the calendar becomes a day-by-day list with a Move date picker, and dialogs open full screen. Safe areas (notch, home indicator) are respected, fields are 16 px so iOS doesn't zoom, and touch targets are at least 44 px. It can be added to the home screen (`manifest.webmanifest`, icons in `prototype/icons/`; no service worker, so it still needs the network or a local server).
- **Fonts**: Fraunces and Inter (open licence, from the OneBit design system) for the app, with Latin Extended subsets so ă â î ș ț render on screen and in exported images. Posts can also use Plus Jakarta Sans and macOS's built-in fonts; fonts a device lacks, or that lack ă ș ț, are hidden.
- Content Studio: 6 formats, drag-and-drop upload with rejection of unsupported or oversized files, reordering, the story with optional fields, 5 angles plus a challenged weak idea and repetition warnings, 6–7 hooks, slide text for each photo in narrative order, 3 caption styles, CTAs, and hashtags.
- Visual editor: the real photo with editable overlay text. Changes apply to one slide only, unless you choose apply to all. It includes highlights, an automatic contrast fade and text placement (each one explained), and a side-by-side design comparison.
- Carousel preview, and PNG/JPEG export at 1080×1350, 1080×1080 or 1080×1920, per slide or as a ZIP with the caption. The preview and the export use the same renderer, so the files match what you see.
- Everything persists (projects in localStorage, photos in IndexedDB). Reopen a post later and keep editing.
- Phase 2 previews, kept light: pillars, "What should I post today?", content mix, a drag-and-drop calendar with gap warnings, and manual analytics with labelled insights.

## What is simulated

- **AI is in mock mode** and labelled as such in the app. `js/ai.js` builds structured outputs from the creator's own inputs and fixed writing rules; no language model is called. Each function is the contract a server-side LLM call would fulfil.
- **Image understanding** is pixel-based (brightness, tone, the calmest area for text). It is real analysis, but it doesn't recognise what is in the photo.
- **Settings** can simulate AI latency and AI errors, so you can see the loading and error states.
- The post fonts other than Fraunces, Inter and Plus Jakarta Sans are macOS fonts, so other devices see fewer. The real app would bundle licensed web fonts. There are no accounts and no server.

## Files

| Path | What |
| --- | --- |
| `prototype/js/render.js` | Canvas renderer (preview = export), legibility logic, ZIP writer |
| `prototype/js/ai.js` | Mock AI: strategy, follow-ups, angles, content, ideas, insights |
| `prototype/js/data.js` | Font library, pairings, palettes, text styles, starter looks, formats, sample photos (drawn in code), demo creator (fictional) |
| `prototype/js/i18n.js`, `prototype/js/i18n/{ro,en}.js` | Language layer and one dictionary per language |
| `scripts/i18n-check.js` | `node scripts/i18n-check.js`: missing keys, plural forms, placeholders, diacritics in Romanian, unknown keys in code |
| `prototype/js/store.js` | Persistence |
| `prototype/js/speech.js` | Voice input on text fields |
| `prototype/fonts/` | Fraunces, Inter, Plus Jakarta Sans (OFL licences included) |
| `prototype/js/views-*.js` | Screens |
| `prototype/manifest.webmanifest`, `prototype/icons/` | Home-screen install (relative paths, works from a subpath) |
