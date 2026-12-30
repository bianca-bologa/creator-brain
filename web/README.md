# Creator Brain web app

The real app (PRD Phase 1), mobile-web first: Next.js 16 (App Router, React Server Components), strict TypeScript, Supabase (Postgres, Auth, Storage) in the EU (Frankfurt), hosted on Vercel. AI runs in `../worker/` on the always-on Mac through the Claude subscription: the app only queues AI jobs. The design comes from `../prototype/`, which stays the design sandbox.

**Step 5 of 6 (this step):** the editor, preview and export (prd.md section 6), which complete the section 15 flow end to end.

- Editor (`/studio/<id>/editor`, `?slide=N`): every photo with its text overlay, drawn by the shared renderer in the post's look. Per-slide changes to the text (heading, body, *highlight*), fonts, size, weight, colours, alignment, position (top / middle / bottom plus a fine shift), background, opacity, padding, corner radius, shadow, highlight style, frame and the readability fade. A slide stores only what differs from the look (`slides.style`), so editing one slide never changes another. "Apply this slide's style to all slides" and "Reset to the look" are explicit. You can switch the post's look (each slide keeps its own changes) or compare it side by side with another look and pick it. Undo and redo (buttons, Ctrl/Cmd+Z outside text fields). Everything autosaves, with a "Saved" indicator. The renderer's readability notes appear in the app language. On phones the slide stays pinned under the top bar and swipes between slides, the Text / Type / Colour / Position / Effects tabs stick under it, and the slide strip scrolls sideways. ← → change slides on a keyboard.
- Preview (`/studio/<id>/preview`): a phone mock-up at the format's aspect ratio, shown like a feed post (creator, slide, dots, caption, call to action, hashtags). Move between slides with swipe, the arrows, ← → or the all-slides row.
- Export (`/studio/<id>/export`): PNG or JPEG (quality 60-100 %) at the format's full resolution (1080 × 1350 for posts and carousels, 1080 × 1920 for stories). Files are drawn in the browser by the same renderer from the **original** photos. The app asks for fresh signed URLs right before exporting, never uses the previews, and never modifies the originals. You can download one slide or all of them as a ZIP (a small dependency-free writer, `src/lib/export/zip.ts`) with a caption `.txt` (caption, call to action, hashtags). File names come from the title as an ASCII slug plus a two-digit slide number, e.g. `inot-la-6-fara-chef-slide-01.jpg`. Copy the caption. Where the browser can share files (phones), "Share N images" opens the system sheet (save to Photos, send to Instagram); otherwise the files download. The post is marked exported (`status`, `exported_at`), the Studio list shows it, and it stays editable.
- "Continue" opens a generated (or exported) post in the editor with all edits intact. Earlier posts open the first step that is not done.
- `/api/v1/content/<id>/generated` takes the editor's edits (`{ kind: "slideStyle", id, style }`, `{ kind: "styleToAll", id }`). `GET /api/v1/content/<id>/export` returns signed URLs of the originals, and `POST` records an export.

**Storage CORS (needed for drawing and exporting).** The browser draws photos on a canvas and reads the canvas back (readability check, PNG/JPEG encoding). That only works when Storage answers with CORS approval. Every photo is requested with `crossOrigin="anonymous"`, so no non-CORS copy ends up in the browser cache. Hosted Supabase Storage sends `Access-Control-Allow-Origin: *` on object and signed-URL responses, so a standard project needs **no setting**. If you put a CDN, custom domain or proxy in front of Storage, it must keep that header (or send your app's origin) on `GET` responses. If the header is missing, the editor shows a note and the export shows a clear CORS message instead of failing silently. The production CSP already allows the Supabase origin in `img-src` and `connect-src`.

**Step 4:** Content Studio up to the generated content (prd.md section 5).

- `/studio`: the project's posts with their first slide as a thumbnail, format, media count, status (draft, ready to edit, exported), "Continue" at the right step, delete with a confirmation. The Create tab and "Create new content" open `/studio/new`.
- Media (`/studio/new`, `/studio/<id>/media`): format, then photos from the phone (several at once, `accept="image/*"`, no `capture`; videos are stored and marked "later"), checked in the browser (type, 25 MB, at most 10) and uploaded **straight to the private `media` bucket** with progress, through signed upload URLs for paths the server chose (`<uid>/<project>/<post>/<mediaId>.<ext>`). The server then checks the stored object and records it. For each photo the browser also uploads a small JPEG preview with the EXIF orientation applied (the AI and thumbnails use it); the original is never modified. Reorder (drag on desktop, arrows on touch), remove, sample photos. Photos are shown through short-lived signed URLs. The post is created with the first upload.
- Story (`/studio/<id>/story`): the story, optional detail, working title, dictation (Web Speech API, ro-RO / en-GB) where the browser has it, autosave, and what the AI will use.
- Angles (`/studio/<id>/angles`): an `image_analysis` job (what is in each photo, mood, calm area for text, cautions, suggested order), then an `angles` job grounded in the story, the photos, the approved strategy and recent posts; one challenged weak idea pointing at a stronger one; pick an angle and a look, or ask for new angles.
- Content (`/studio/<id>/content`): a `generate` job writes hooks, one slide per photo (in order), three captions, CTAs, keywords and hashtags; the result is applied once by `apply_generate_job()`. Hooks as auto-growing one-line fields, slide text with live canvas thumbnails in the post's look, caption tabs, CTA choice and "put the CTA on the last slide", keywords and hashtags; everything autosaves; regenerate with a confirm.
- `/api/v1/content/...` offers the same operations to a future native app.

**Step 3:** Looks, the saved design systems (prd.md section 4).

- `/looks`: your looks as cards with live previews, the default badge, duplicate, make default, delete (with a confirmation); starter looks with a preview dialog; "Build a new look". `/looks/starters` lists all 14.
- `/looks/[id]`: the Look builder with tabs for fonts, colours, text style, layout and details; live preview (pinned under the top bar on phones); shuffle with locks; sample photos; combinations to try; colours from the photo; a contrast reading; save with a stale-write check.
- One canvas renderer in `src/lib/render` (photo untouched, then text layers; legibility fade; fonts loaded with `document.fonts.load` incl. latin-ext before drawing). The editor, preview and export reuse it.
- Fonts: only fonts that draw ă â î ș ț. Fraunces, Inter and Plus Jakarta Sans are self-hosted (`public/fonts`, OFL); Apple device fonts are offered when the device has them and they pass the Romanian-letter check.
- The dashboard checklist ("First look saved") and Looks card are real; the strategy-approved callout links to the starter looks.

**Step 2:** project onboarding and the AI creator strategy, end to end.

- Onboarding steps 1-5 as real forms (`/onboarding/<id>/<step>`): autosave, validation (name and creator required, follower target above the current count, dates in the future), sticky Back / Save and exit / Continue bar on phones, resume at the last step; "New project" resumes an unfinished one.
- Step 5 asks the AI computer for follow-up questions (a `followups` job); answer or skip each one.
- Step 6 and `/strategy`: the AI strategy (a `strategy` job) as a sectioned document with "You said" facts and "AI hypothesis" blocks; edit a section, regenerate (with a confirm), approve (`approve_strategy()`), version history.
- Dashboard: setup checklist, approved positioning line and pillars with shares.
- Job states everywhere: waiting, "AI computer seems off", running, done, failed with retry.

**Step 1:**

- Sign-in by email magic link for allowlisted addresses.
- The phone and desktop shell.
- Dashboard listing your projects, a minimal "new project" form, and Settings (language, theme, AI computer status).
- The whole Phase 1 database with Row Level Security.
- The AI job queue.
- The `/api/v1` API for a future native app.


## Run locally

```sh
cd web
nvm use            # Node 24 (any Node >= 24 works)
npm ci
cp .env.example .env.local   # fill in after creating the Supabase project (below)
npm run dev        # http://localhost:3000
```

| Script | What |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js. The build needs no credentials: env is read at request time. |
| `npm run lint` / `typecheck` | ESLint (next/core-web-vitals + TypeScript), `tsc --noEmit` |
| `npm test` | Vitest. Includes the migrations and RLS run on real Postgres (PGlite), the onboarding, strategy, content, editor and export flows end to end through supabase-js against a PGlite-backed fake Supabase (`tests/support/fakeSupabase.ts`), repositories with a mocked Supabase client, validators, the allowlist, and the i18n checker. |
| `npm run test:e2e` | Playwright smoke tests of public pages against `next dev`, using placeholder env. Run `npx playwright install chromium` once, or set `PLAYWRIGHT_CHROME=1` to use your installed Chrome. |

Without a Supabase project, `/login` still renders and every other page redirects to it. Sending a link shows "Sign-in is not configured" when the URL or key is missing.

## Environment variables

| Name | Where | What |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel + `.env.local` | Publishable key (`sb_publishable_…`). `NEXT_PUBLIC_SUPABASE_ANON_KEY` is accepted for older projects. Safe in the browser: RLS protects the data. |
| `ALLOWED_EMAILS` | Vercel + `.env.local` | Comma-separated addresses that may sign in. Server-only, never in the repo. Empty means nobody. |
| `NEXT_PUBLIC_SITE_URL` | Vercel + `.env.local` | `https://<your-app>.vercel.app` in production, `http://localhost:3000` locally. Used for magic-link redirects; required in production. |
| `AI_MODE` | Vercel + `.env.local` | `mock` or `claude`. Display only; set the same value in `worker/.env`. |

No secret key, service-role key or AI key belongs in the web app. The worker's Supabase secret key lives only in `worker/.env` on the Mac.

## 1. Create the Supabase project (EU, Frankfurt)

1. Sign in at supabase.com and choose **New project**. Pick your organisation, give it a name, generate a strong database password and store it in your password manager. Choose **Region: Central EU (Frankfurt)**, then **Create**. The free plan is enough to start.
2. Go to **Project Settings > API Keys** and copy the **publishable** key, and the project URL from **Project Settings > Data API**.

## 2. Apply the migrations

Pick one of these:

- **SQL editor.** In the dashboard, open **SQL Editor > New query**, paste each file from `web/supabase/migrations/` **in file-name order**, and run them one by one:
  1. `20261230120000_schema.sql`
  2. `20261230120100_rls.sql`
  3. `20261230120200_storage.sql`
  4. `20261230120300_ai_jobs.sql`
  5. `20261231090000_onboarding_strategy.sql`
  6. `20261231120000_looks.sql`
  7. `20261231150000_content_studio.sql`
- **Supabase CLI.** From `web/`, run `npx supabase login`, then `npx supabase link --project-ref <ref>` (it asks for the database password), then `npx supabase db push`.

Then check the result:

- **Table Editor.** The tables `projects`, `strategies`, `looks`, `content_projects`, `media_assets`, `slides`, `hooks`, `captions`, `ctas`, `ai_jobs` and `ai_workers` exist, each marked "RLS enabled".
- **Storage.** The bucket `media` exists and is **private**.

What the rules are and why: `web/supabase/README.md`.

## 3. Auth settings (magic link only, one user)

The safer setup is to **turn sign-ups off** and create your user yourself. The app's allowlist then works as a second lock. Turning sign-ups off also matters for another reason: the publishable key is public, and anyone could call Supabase's sign-up API directly, bypassing the app.

1. **Turn sign-ups off.** Go to **Authentication > Sign In / Providers**. Turn **Allow new users to sign up** OFF. Keep **Email** enabled; magic links are part of it. Leave other providers off.
2. **Create your user.** Go to **Authentication > Users > Add user > Create new user**. Enter your email, any long random password (you'll never use it), and tick **Auto Confirm User**. Put the same address in `ALLOWED_EMAILS`.
3. **Set the URLs.** Go to **Authentication > URL Configuration**.
   - **Site URL:** `https://<your-app>.vercel.app`
   - **Redirect URLs:** `http://localhost:3000/auth/callback**` and `https://<your-app>.vercel.app/auth/callback**`. Avoid wildcards for preview deployments; a preview's links then fall back to the Site URL.
4. **Change the email template (recommended).** Go to **Authentication > Emails > Templates > Magic Link** and replace the link with:

   ```html
   <p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Intra in Creator Brain / Sign in</a></p>
   ```

   This link works even when your phone opens it in a different browser or in the mail app's viewer. The default template (`{{ .ConfirmationURL }}`) also works, but only in the same browser that asked for the link.
5. **Email delivery.** Supabase's built-in email is rate-limited (a few emails per hour) and fine for one user. For more, configure custom SMTP under **Authentication > Emails > SMTP Settings**.

**Troubleshooting.** For privacy, the login form says "check your email" for every valid address. If no email arrives, check that the address is in `ALLOWED_EMAILS` and was created as a user in step 2. Then check **Authentication > Logs**.

## 4. Deploy on Vercel

1. In Vercel, choose **Add New > Project**, import the GitHub repository, and set **Root Directory** to `web`. The framework (Next.js) is detected. Node 24 comes from `engines` in `package.json`.
2. In **Settings > Environment Variables**, add the five variables above for **Production** (and **Preview** if you use previews). `NEXT_PUBLIC_SITE_URL` must be the production domain.
3. Optionally, in **Settings > Functions**, set the region to **Frankfurt (fra1)**, next to the database.
4. Deploy. Then put the Vercel domain into Supabase's Site URL and Redirect URLs (step 3) if you haven't yet.
5. On your phone, open the domain, sign in, and use **Share > Add to Home Screen**. The app installs with its icon (`app/manifest.ts`, `public/icons/`).

## 5. Start the AI worker on the Mac

See `../worker/README.md`. Start with `AI_MODE=mock`, then switch to `claude`. While the Mac is off, AI requests wait in the queue, and the app says so.

## How the code is organised

```
src/
  app/                    routes (Server Components by default)
    (app)/                signed-in pages: Home, projects, settings, placeholders; layout = AppShell
    login/, auth/callback magic-link sign-in
    api/v1/               JSON API for a future native app (Bearer token or cookie session)
    actions/              server actions: preferences, sign-out
  components/             AppShell, tab bar, More sheet, theme and language switches, AI job status
  server/                 server-only: env, auth (allowlist, session), repositories, validation (zod), ai, CSP
  shared/ai/              the AI contract (zod schemas per job kind), also imported by worker/
  i18n/                   ro (default, no diacritics) and en messages, t(), plurals with Intl.PluralRules
  proxy.ts                CSP nonce, Supabase session refresh, route protection, allowlist
supabase/migrations/      SQL schema, RLS, storage, AI queue
tests/unit/, tests/e2e/   Vitest, Playwright
```

- **Data access goes through `src/server/repositories/`.** Repositories are called by Server Components, server actions and `/api/v1` route handlers alike, so a native app gets the same logic. Each repository validates input with zod and filters on the user in addition to RLS.
- **The AI boundary is `src/server/ai/`.** Calls like `AI.strategy(…)` mirror `prototype/js/ai.js`, but each one enqueues a job: only its kind and ids, since the worker reads the input from the owner's rows (there is no endpoint to enqueue a job with an input). Poll its status with `GET /api/v1/ai-jobs/:id` (or the `useAiJob` hook and `AiJobStatus` component).
- **Languages.** Romanian is the default, written without diacritics, and English is second. Add every key to both `src/i18n/messages/en.ts` and `ro.ts`; `npm test` checks that both have the same keys and placeholders, all plural forms, and no diacritics in Romanian.

## Security notes

- **Secrets.** No secret reaches the browser: only `NEXT_PUBLIC_*` values are bundled, and server modules import `server-only`. ESLint forbids importing `@/server` from components.
- **Who gets in.**
  - The proxy redirects anyone without a session to `/login`.
  - Signed-in users whose email isn't allowlisted are signed out by the proxy and by the auth callback.
  - Every page, action and route handler verifies the user again with Supabase Auth (`requireUser` / `requireApiUser`).
  - RLS enforces ownership in the database.
- **Headers.**
  - A per-request nonce CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `frame-ancestors 'none'`, `object-src 'none'`, with Supabase the only other origin).
  - `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `nosniff`, HSTS and a restrictive `Permissions-Policy`.
- **CSRF.** Server actions check the Origin header (Next.js). Cookie-authenticated `/api/v1` writes require a same-site Origin.
- **Redirects.** `?next=` only accepts same-site paths.

**Residual risks:**

- Whether an address is allowlisted could be inferred from timing or from rate-limit errors.
- Prefetch requests skip the proxy, but pages still check the user themselves.
- Development mode relaxes the CSP (`unsafe-eval`, inline styles) for React tooling.
- The worker's Supabase secret key is powerful; see `worker/README.md`.
