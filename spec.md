# Creator Brain: specification

Draft, written from [prd.md](prd.md). The clickable prototype in `prototype/` implements it (see README.md). Screen ids S-01…S-24 map to the app's screens.

## Problem

Creators who want to grow an account and earn from it juggle notes, Canva, a chatbot and a planner that share no context. Posts end up generic in voice, inconsistent in look, and without a clear reason to exist. Every carousel is redesigned by hand.

## Users

- **Creator (primary).** One person running one or more accounts or brands (for example an Instagram and a TikTok account). Not a designer, not a strategist. Posts several times a week, mostly from a phone, plans and edits at a desk.
- Later, not in version 1: assistants or managers working on a creator's projects.

## Jobs to be done

1. "Help me understand who I am as a creator and what my strategy should be, in writing I can edit and approve."
2. "Give my posts a recognisable look I set up once and reuse."
3. "Turn these photos and the story behind them into a finished carousel that sounds like me, in minutes."
4. "Let me change any word, font, colour or position before I post, without breaking the other slides."
5. "Let me pick up a half-finished post later."
6. (Phase 2) "Tell me what to post next and why, and show me what has worked."

## Scope

### Version 1

Phase 1 of the PRD, end to end: projects and onboarding, AI creator strategy with review, edit, approve and versions, brand identity with a template library and saved design systems, Content Studio (format, image upload, story, angles, hooks, slide text, captions, CTA, hashtags), visual overlay editor, carousel preview, PNG and JPEG export at platform sizes, persistent content projects.

The prototype also shows the Phase 2 areas (Content Strategy, Calendar, Analytics) as light screens, so the navigation and information architecture can be judged now. They are not built in version 1.

### Not in version 1 (non-goals)

- Video editing and video export (Reels, TikTok, Shorts can be chosen as a format for planning, but only image-based export works).
- Instagram or other platform APIs, automatic analytics, scheduling or publishing.
- Generative image editing: photos are never altered or regenerated.
- Teams, shared projects, roles.
- Brand partnership management, media kit, monetisation tracking.
- Phase 2 features beyond the light screens: pillar management, idea generator, calendar planning, performance tracking and AI performance insights.

## Screens

### S-01 Welcome
First run, no projects. Short promise of the product, the main journey in five steps, and one primary action, **Create your first project**. States: default.

### S-02 Onboarding: project
Step 1 of 6. Project name, creator or brand name, platform (Instagram, TikTok, YouTube, Facebook, LinkedIn), account URL (optional), current followers, country, primary language, account status (new, growing, established). A step indicator shows all six steps. States: default, validation error (missing project name, followers not a number).

### S-03 Onboarding: creator profile
Step 2. One large field "What do you enjoy making and what are you naturally good at?", then the optional questions: what makes me different, topics, comfortable on camera, content I refuse to make, values, personality, communication style. Every optional field can be left blank. States: default.

### S-04 Onboarding: audience
Step 3. Ideal audience, age range, gender (optional), location, interests, problems and frustrations, aspirations, what would make them follow, the community I want. States: default.

### S-05 Onboarding: objectives
Step 4. Follower target and date, monthly income target and date, monetisation goals, desired brand partners, preferred industries, other goals. States: default.

### S-06 Onboarding: anything else
Step 5. One open field "Tell us anything else that could help us understand your brand", and focused AI follow-up questions about missing information, each answerable or skippable. Primary action **Create my project**. States: default, follow-up questions shown.

### S-07 Strategy review
Step 6, and later reachable from the project. The Creator Strategy Document with its 14 sections (positioning, value proposition, audience profile, personas, content pillars, formats, frequency, community, growth, partnerships, monetisation roadmap, tone of voice, recurring series, experiments). Audience and goal sections mark what the creator said ("You said") apart from AI hypotheses ("AI hypothesis"). Goal assessment names assumptions and dependencies and promises nothing. Each section is editable; **Approve strategy** makes it the project's context. Version history lists earlier versions. States: generating (loading), draft for review, editing a section, approved, generation error with retry.

### S-08 Dashboard
Project home. Project switcher, next steps for an incomplete setup (strategy, design system), **Create new content**, recent content projects with their status, and a short strategy summary (positioning, pillars). States: setup incomplete, ready.

### S-09 My projects
All projects as cards (name, platform, followers, status), **New project**, open, rename, delete with confirmation. Each project's data is separate. States: default, delete confirmation.

### S-10 Brand identity
The project's saved design systems (for example "Editorial", "Funny motherhood", "Race day"), each with a sample slide preview and the category it is for. Actions: new from template, edit, duplicate, delete, set default. States: empty (no design system yet), default.

### S-11 Template library
The twelve design directions from the PRD (minimalist editorial, bold typography, modern lifestyle, magazine, sporty, playful, minimal black and white, cinematic, elegant premium, personal diary, vintage film, bold storytelling). Each card shows a preview slide. Opening one shows a larger preview on a sample photo and its fonts, palette, sizes, positioning and effects; **Use this template** starts a design system from it. States: grid, template preview.

### S-12 Design system editor
Name and category, then typography (primary, secondary, accent fonts, weights, hierarchy, default sizes), colours (primary, secondary, accent, backgrounds, text, highlights), and design characteristics (position and alignment, text background, shadow, border, gradient, opacity, spacing and margins, corner radius, legibility treatment). A live preview shows the system on two sample photos, one light and one dark. States: editing, saved.

### S-13 Content Studio
The project's content projects: title, format, status (draft, ready, exported), last edited, thumbnail; **Create new content**. States: empty, default.

### S-14 New content: format and media
Choose a format (single image, carousel, Reel, Story, TikTok, YouTube Short; video formats marked "video export later"). Drag and drop or pick photos and videos; uploaded items show as reorderable thumbnails. States: empty drop zone, uploaded (five photos), upload error (unsupported file or too large).

### S-15 Story
"Tell us the story behind this content" as a large field, then optional fields: what happened, emotion, main message, desired reaction, particular story, extra instructions. A side panel shows the context the AI will use (strategy, audience, design system, recent topics). States: default.

### S-16 Angles
Four to six creative angles, each with its approach (humour, vulnerability, storytelling, education, entertainment, motivation), sample line, the objective it serves (attention, engagement, trust, followers, monetisation) and why it fits. The AI may flag a weak or repeated angle and suggest a stronger one. Pick one, choose the design system, **Generate content**. States: generating (loading), angles ready, a challenged idea, error with retry.

### S-17 Generated content
Hooks (at least five, pick one, regenerate), slide-by-slide text with each slide's narrative role (hook, context, development, payoff, call to action), three captions (short, storytelling, community), CTA suggestions, keywords and a few hashtags. Every text is editable. **Open in editor**. States: generating (loading), ready, error with retry.

### S-18 Visual editor
The real photo with the design applied as editable overlay layers. A slide strip to move between slides. Controls: text, font family, size, weight, colour, position, alignment, text background, opacity, shadow, highlight, margins and spacing. A change applies to the current slide only; **Apply to all slides** is explicit. A note appears when the editor moved text or added a contrast treatment for legibility. Compare the same slide in two design systems side by side. Autosave status. States: editing slide, legibility adjusted, compare designs, saved.

### S-19 Carousel preview
The whole carousel as it will look on the platform, with previous and next and a row of all slides, plus the chosen caption. States: default.

### S-20 Export
File type (PNG or JPEG), quality, size (for example 1080 x 1350 portrait, 1080 x 1080 square, 1080 x 1920 story), download one slide or all as a ZIP. Originals are kept apart and unchanged. States: options, exporting, done.

### S-21 Content strategy (Phase 2, light)
Content pillars with share of the mix, ideas per pillar, **What should I post today?** with three ideas, each with its objective and reasoning, and the target content mix. States: default.

### S-22 Calendar (Phase 2, light)
Month view with planned, draft and published posts coloured by pillar, and a gap warning. States: month.

### S-23 Analytics (Phase 2, light)
Manual metrics per post (reach, views, likes, comments, shares, saves, profile visits, new followers, engagement rate), and observations labelled as observed pattern, correlation or hypothesis. States: empty, default.

### S-24 Settings
Account, AI mode (shows "Mock AI" clearly when no AI credentials are configured), data export, delete account. States: default.

## Flows

### F-01 First project
S-01, then S-02, S-03, S-04, S-05, S-06, S-07, then S-08.

### F-02 Set up a visual identity
S-08, then S-10, S-11, S-12, then back to S-10.

### F-03 Create a carousel
S-08, then S-14, S-15, S-16, S-17, S-18, S-19, S-20.

### F-04 Continue editing later
S-13, then S-18.

### F-05 Switch project
S-08, then S-09, then S-08.

### F-06 Plan what to post (Phase 2)
S-08, then S-21, S-22.

## Requirements

### Projects and onboarding
- R-01: A first-time user sees a welcome screen with one primary action to create a first project.
- R-02: Onboarding has six steps, shows progress, and lets the creator go back and forward without losing input.
- R-03: Only project name, creator name and platform are required; every other onboarding field can be left blank and edited later.
- R-04: Invalid onboarding input shows an error next to the field that caused it.
- R-05: The AI may ask focused follow-up questions on missing information, and each can be skipped.
- R-06: A user can have several projects; each project's profile, strategy, design systems and content are visible only inside that project.

### Strategy
- R-07: After onboarding the AI generates a Creator Strategy Document with the 14 sections of the PRD.
- R-08: The strategy marks what the creator provided apart from AI hypotheses.
- R-09: Goal assessment lists assumptions and dependencies and never promises specific results.
- R-10: The creator can edit any strategy section and approve the strategy.
- R-11: Every approved version is kept; the history shows each version's date and what changed.
- R-12: The approved strategy is part of the context of every later AI generation in that project.
- R-13: Loading and error states are shown for every AI generation, and an error offers retry without losing input.

### Brand identity
- R-14: A template library offers at least 12 design directions, each previewable on a sample photo before it is chosen.
- R-15: Each template defines fonts, palette, type sizes, positioning rules, background treatment and text effects.
- R-16: A creator can create, edit, duplicate, delete and name design systems per project, and mark one as the default.
- R-17: A design system holds typography, colours and design characteristics as listed in PRD 4.1.
- R-18: The design system editor shows a live preview on a light and a dark photo.
- R-19: Saved design systems are offered whenever content is created in that project.

### Content creation
- R-20: The creator chooses one of six formats; video formats are marked as video export later.
- R-21: The creator can upload several photos by drag and drop or file picker, and reorder them.
- R-22: An unsupported or too large file is rejected with a clear message, and the other files stay.
- R-23: The story is one large field plus optional fields; the creator can continue with only the story filled in.
- R-24: The AI proposes at least four angles, each with its approach, objective and reasoning, and does not default to motivation.
- R-25: The AI can challenge a weak or repeated idea and suggest a stronger one.
- R-26: The AI generates at least five hooks, slide text for every photo in a narrative order, three caption styles, CTA suggestions, and a short list of keywords and hashtags.
- R-27: Slide texts differ from one another and each slide shows its narrative role.
- R-28: Every generated text can be edited.
- R-29: The generation uses the image content (what is in each photo) as well as the story.

### Editor, preview and export
- R-30: The editor shows the real photo with the design system applied as editable overlay text.
- R-31: The creator can change text, font family, size, weight, colour, position, alignment, text background, opacity, shadow, highlight, margins and spacing.
- R-32: A change applies to the current slide only, unless the creator chooses Apply to all slides.
- R-33: When the editor moves text or adds a contrast treatment for legibility, it says so, and the design system stays the same.
- R-34: The creator can compare one slide in two design systems side by side.
- R-35: The creator can preview each slide and the full carousel, moving between slides.
- R-36: Export produces PNG or JPEG at the chosen platform size, one slide or all slides.
- R-37: The original photos are never altered; exported files are stored apart from them.
- R-38: Content projects save automatically and can be reopened and edited later with all texts and design choices.

### Phase 2 preview and settings
- R-39: The Content strategy screen shows pillars, a What should I post today? suggestion list with objective and reasoning, and the content mix.
- R-40: The calendar shows planned, draft and published content by pillar and flags gaps.
- R-41: Analytics accepts manual metrics and labels each insight as observed pattern, correlation or hypothesis.
- R-42: When AI credentials are missing the app runs in a clearly labelled mock AI mode.
- R-43: Every screen works with the keyboard and at 390 pixels wide, in light and dark.

## Data

| Data | Classification | Notes |
| --- | --- | --- |
| Account (email, name) | personal | Owner only. |
| Project, creator profile, audience, objectives | personal | Free text about the creator and often their children. Owner only, per project. |
| Strategy versions | personal | Kept for the life of the project. |
| Design systems | internal | Per project. |
| Uploaded photos and videos | sensitive | May show children and faces. Private storage, owner only, never public URLs. Kept until the content project is deleted. |
| Generated texts, overlays, exported files | personal | Per content project. |
| Performance metrics (Phase 2) | internal | Entered by the creator. |

Photos and profile text are sent to the AI provider for generation; the provider and its retention terms are an architecture decision.

## Pricing and payments

None in version 1. No Stripe touchpoints.

## Privacy

- Collected: account email, creator and audience descriptions, photos, generated content.
- Photos may show children: never used for training, never shared, never public.
- The creator can export all their data and delete a project or their account, which deletes its media.
- The AI provider is disclosed in Settings.

## Success measures

- The Director completes the PRD section 15 acceptance walk-through (create project to export five slides) in under 20 minutes on the first try.
- From story to exported carousel in under 10 minutes for a returning creator.
- At least 3 of 5 generated hooks rated "would post" by the Director on the sample story.

## Risks

- AI cost: generation with image understanding needs a paid LLM API; the studio rule is no paid API key without the Director. Spend decision at architecture time.
- AI quality: generic, cliché output would sink the product; needs prompt design and evaluation with real stories.
- Photos of children: highest-sensitivity data; storage, access and provider terms must pass the security gate.
- Rendering fidelity: what the editor shows must match the exported file exactly (fonts, wrapping); needs one rendering path for preview and export.
- Fonts: font licensing for the template fonts.

## Open questions

- Which LLM provider and monthly AI spend cap.
- Single user per account in version 1, or invite a helper later?
- Which fonts may the templates offer (licensing)?
