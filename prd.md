# AI-Powered Content Creation Studio
## Product Requirements Document (PRD)

## 1. Product vision

Build a web application for content creators, influencers, and personal brands who want to grow their social media presence, build an engaged community, develop a recognizable visual identity, and monetize their content.

The application should combine five capabilities:

- **Personal social media strategist:** Understands the creator, audience, goals, and content strategy.
- **AI content strategist:** Recommends what to publish and why.
- **Creative director:** Helps establish and maintain a consistent visual identity.
- **Visual content designer:** Applies editable design systems to photos and, eventually, videos.
- **AI copywriter:** Generates hooks, slide text, captions, and calls to action in the creator's voice.

The goal is to take a creator from an idea, story, photo, or video to a strategically designed, visually consistent, ready-to-publish social media asset.

**Product principle:** Every piece of content should have a purpose, a recognizable visual identity, and a reason to exist.

This should be a real, usable application—not just a static prototype or a collection of screens.

---

## 2. Application structure

The application should contain these main areas:

1. Dashboard
2. My Projects
3. Content Studio
4. Brand Identity / Design System
5. Content Strategy
6. Content Calendar
7. Performance & Analytics
8. Settings

Users can create multiple projects. Each project represents a social media account or personal brand and has its own creator profile, audience, objectives, strategy, and visual identity.

Example projects:

- Bianca Bologa – Instagram
- Bianca Bologa – TikTok
- A separate lifestyle or business account

Keep each project's data and settings separate.

---

## 3. Onboarding: create a project

When a user first opens the application, show a clear welcome screen and a **Create your first project** action.

Use a guided onboarding flow. Allow users to leave optional fields blank and return to edit information later.

### Step 1 — Project information

Fields:

- Project name
- Creator / brand name
- Social platform: Instagram, TikTok, YouTube, Facebook, LinkedIn
- Account URL (optional)
- Current follower count
- Country and primary language
- Account status: new, growing, or established

Example:

- Project: Bianca Bologa Instagram
- Platform: Instagram
- Language: Romanian
- Current followers: 690

### Step 2 — Creator profile

Provide a large free-text field where the creator describes the content they enjoy making and what they are naturally good at.

Example:

> I enjoy running, cycling, swimming, travelling with my kids, doing funny things with my children, sharing the reality of motherhood, talking about everyday responsibilities as a mom, sharing my fitness journey, and encouraging other women to prioritize themselves.

Also collect:

- What makes me different?
- What topics do I enjoy discussing?
- What am I comfortable showing on camera?
- What type of content do I refuse to create?
- What are my personal values?
- How would I describe my personality?
- What is my preferred communication style?

The AI should analyze the answers and create a **Creator Personality Profile**.

### Step 3 — Target audience

Collect:

- Who is my ideal audience?
- Age range
- Gender (optional)
- Geographic location
- Interests
- Problems and frustrations
- Aspirations
- What content would make them follow me?
- What kind of community do I want to create?

The AI should identify potential audience segments and suggest useful audience characteristics. Clearly distinguish user-provided facts from AI-generated hypotheses.

### Step 4 — Business objectives

Collect:

- Follower growth target and target date
- Monthly income target and target date
- Monetization objectives
- Desired brand partnerships
- Preferred industries
- Other business objectives

Example:

> I want to grow my Instagram account to 50,000 followers. I want to attract sponsored campaigns with brands such as MyProtein, Nike, travel agencies, kids' playgrounds, and family-oriented brands. I want to build a personal brand that generates income through Instagram within two years. My target income is EUR 8,000 per month.

The AI should assess the goals, identify assumptions and dependencies, and suggest a realistic growth and monetization strategy. It must not promise specific results.

### Step 5 — Additional information

Include an open text field:

**Tell us anything else that could help us understand your brand.**

The AI may ask focused follow-up questions if important information is missing.

### Step 6 — Generate the creator strategy

After onboarding, the user selects **Create my project**.

Generate a Creator Strategy Document containing:

1. Creator positioning
2. Unique value proposition
3. Target audience profile
4. Audience personas
5. Content pillars
6. Recommended content formats
7. Recommended publishing frequency
8. Community-building strategy
9. Follower growth strategy
10. Brand partnership strategy
11. Monetization roadmap
12. Tone of voice
13. Recurring content themes and series
14. Recommended content experiments

The user must be able to review, edit, and approve the strategy.

**Persistence requirement:** The approved strategy becomes persistent project context and must inform all future AI-generated content. Keep track of strategy versions and updates.

---

## 4. Brand identity and design system

This is a core feature. Creators need a repeatable visual system so that their posts look consistent without manually rebuilding every design.

### 4.1 Create a visual identity

Help the user define:

**Typography**

- Primary font
- Secondary font
- Accent font
- Font weights
- Typography hierarchy
- Default text sizes

**Colors**

- Primary brand color
- Secondary brand color
- Accent color
- Background colors
- Text colors
- Highlight colors

**Design characteristics**

- Text positioning and alignment
- Text background styles
- Shadows
- Borders
- Gradients
- Opacity
- Spacing and margins
- Corner radius

### 4.2 Visual design templates

Provide a template library with previewable design directions, such as:

1. Minimalist editorial
2. Bold typography
3. Modern lifestyle
4. Magazine / editorial
5. Sporty and energetic
6. Playful and colorful
7. Minimal black and white
8. Cinematic
9. Elegant and premium
10. Personal diary
11. Vintage film
12. Bold Instagram storytelling

Each template should define its fonts, palette, typography sizes, positioning rules, background treatments, and text effects.

Users must be able to preview a template before selecting it.

### 4.3 Save custom design systems

Users can create, edit, duplicate, and save named design systems.

Example: **Bianca Editorial**

- Primary font: selected font
- Secondary font: selected font
- Primary color: selected color
- Secondary color: selected color
- Hook position: selected position
- Hook size: selected size
- Highlight style: selected style

Users may create different systems for different content categories, such as:

- Motivational content
- Funny motherhood content
- Sports content
- Travel content

A saved design system must be available whenever the user creates content in that project.

### 4.4 Consistency with intelligent adaptation

Maintain the design identity across images with different lighting, colors, and compositions.

The editor may adjust text placement or use an approved contrast treatment to keep text readable, but it must preserve the selected design system.

---

## 5. Content Studio — core workflow

The Content Studio is the most important part of the application.

Provide a prominent **Create new content** action.

### 5.1 Choose a content format

Support:

- Instagram single-image post
- Instagram carousel
- Instagram Reel
- Instagram Story
- TikTok video
- YouTube Short

Users can upload one or multiple photographs, videos, or a combination of photos and videos. Support drag-and-drop upload.

For the MVP, image-based content creation and export are required. Video editing and video export can be implemented in a later phase.

### 5.2 Describe the content

After uploading media, show a large field:

**Tell us the story behind this content.**

Example:

> These pictures were taken this morning at 6 AM at the swimming pool. I had absolutely no motivation to wake up and go swimming, but I did it anyway. Now I feel good about myself because I managed to do something for myself before the day even started. I want to communicate that motivation doesn't always come before action. Sometimes you just need to show up.

Additional optional fields:

- What happened?
- What emotion do I want to communicate?
- What is the main message?
- What reaction do I want from my audience?
- Is there a particular story I want to tell?
- Additional instructions

Users should be able to proceed without completing every optional field.

### 5.3 AI content strategy and angles

Before generating content, the AI should consider:

- Creator profile and personality
- Approved project strategy
- Target audience
- Uploaded media and visual context
- Creator's description of the story
- Selected social format
- Selected design system
- Relevant content history, to reduce repetition

The AI should propose multiple creative angles.

Example for the swimming story:

- **Relatable motherhood:** “Nobody tells you how difficult it is to find time for yourself when you're a mom.”
- **Motivation:** “Sometimes the hardest part of a workout is getting yourself through the door.”
- **Community building:** “To every woman who keeps postponing her own plans: this is your reminder.”
- **Personal storytelling:** “6 AM. No motivation. Still showed up.”

Users select the angle they prefer before generating the final content.

The AI should choose an appropriate approach—humour, vulnerability, storytelling, education, entertainment, or motivation—rather than defaulting to motivational content every time.

### 5.4 Generate content

After the user selects an angle and design system, they click **Generate content**.

Generate the following:

#### A. Hooks

Generate at least five hook options.

Hooks should be:

- Attention-grabbing
- Authentic and specific
- Appropriate for the creator's personality
- Relevant to the target audience
- Designed to create curiosity, recognition, or an emotional response

Avoid generic motivational quotes, clichés, and obvious AI-generated phrasing.

#### B. Text overlays

For each uploaded photograph, generate an appropriate text overlay.

For carousels, use a coherent narrative structure, for example:

- Slide 1: Strong opening hook
- Slide 2: Context
- Slide 3: Development of the story
- Slide 4: Main insight or emotional payoff
- Final slide: Call to action

Each slide should contribute to the story. Do not repeat the same text on every image. Keep text concise and appropriate for the image.

Allow the user to edit every generated text element.

#### C. Caption

Generate a caption that expands on the story, sounds human, encourages interaction, matches the creator's voice, and does not unnecessarily repeat the hook.

Provide three alternatives:

- Short and punchy
- Personal storytelling
- Community engagement

#### D. Call to action

Suggest relevant CTAs, such as:

- Ask a question
- Encourage people to share their experiences
- Encourage saving the post
- Encourage sharing with a friend
- Encourage following the account

The CTA should fit the content and should not feel forced.

#### E. Hashtags and keywords

Suggest relevant keywords and hashtags when useful. Avoid stuffing captions with generic hashtags.

---

## 6. Visual Content Editor

The user must see the actual photograph with the selected design applied. Do not merely provide written recommendations for fonts and colors.

### 6.1 Preview

Example workflow:

1. User uploads five photographs.
2. User selects the “Bianca Editorial” design system.
3. AI generates five slide texts.
4. The application renders the five photographs with their text overlays.
5. The user previews each image and the complete carousel.

Provide:

- Individual image preview
- Full carousel preview
- A way to navigate between slides
- A way to compare design alternatives

### 6.2 Editing controls

Users must be able to:

- Edit text directly
- Change font family
- Change font size
- Change font weight
- Change text color
- Change text position
- Change text alignment
- Change text background
- Adjust opacity
- Add or adjust shadows
- Add highlights
- Adjust margins and spacing

Editing one slide must not unexpectedly modify other slides. Provide an explicit option to apply a change to all slides when appropriate.

All text overlays must remain editable until export.

### 6.3 Design consistency

The editor should preserve the selected design system across all slides:

- Font family
- Typography hierarchy
- Color rules
- Margins
- Positioning logic
- Visual style

The editor may intelligently reposition text where necessary for legibility while preserving the visual identity.

### 6.4 Image preservation

The original uploaded photograph must remain unchanged.

Do not alter or regenerate:

- Faces
- Body proportions
- Clothing
- Objects
- Environment

For the MVP, focus on adding editable design elements over the original photograph. Do not use generative image editing to recreate the photograph.

Keep original source media separate from rendered/exported assets.

### 6.5 Export

Allow users to:

- Download individual slides
- Download the complete carousel
- Export high-quality PNG or JPEG files
- Export in appropriate social media dimensions
- Save the content project for later editing

For video content, plan an overlay editor and video export capability for a later phase.

---

## 7. Content Strategy Assistant

The application should help users decide **what to publish**, not only how to design it.

### 7.1 Content pillars

Recommend content pillars based on the creator profile and approved strategy.

For each pillar, suggest:

- Content ideas
- Recurring series
- Reel concepts
- Carousel concepts
- Story ideas
- Potential hooks
- Community engagement opportunities

Allow users to edit, add, remove, and prioritize pillars.

### 7.2 Content idea generator

Include a feature called **What should I post today?**

Generate ideas using:

- Creator profile
- Target audience
- Content pillars
- Business objectives
- Previous content
- Recent topics covered
- User-selected constraints

Avoid repeatedly suggesting the same idea.

### 7.3 Community-building recommendations

Identify opportunities that encourage:

- Conversations
- Comments
- Shared experiences
- Emotional connections
- Audience participation
- A sense of belonging

The goal is to build a real community, not simply accumulate followers.

### 7.4 Content mix

Recommend a balanced mix of:

- Reach and discovery content
- Community-building content
- Personal storytelling
- Educational content
- Entertainment
- Brand positioning
- Monetization-oriented content

Explain why a particular piece of content is recommended and identify its primary objective.

---

## 8. Content Calendar

Create a visual content calendar with weekly and monthly views.

Users should be able to:

- Plan upcoming posts
- Schedule content ideas
- Save drafts
- Track published content
- Assign content pillars
- View planned content distribution
- Identify gaps in publishing consistency
- Move content between dates using drag and drop

For the MVP, the calendar is a planning tool. Automatic scheduling and Instagram publishing are not required.

---

## 9. Performance and Analytics

Initially, allow users to enter performance metrics manually.

Track:

- Followers
- Reach
- Impressions
- Views
- Likes
- Comments
- Shares
- Saves
- Profile visits
- New followers generated by a post
- Engagement rate

The AI should analyze actual recorded data and provide insights, including:

- Which hooks generate the most views?
- Which content pillars generate the most engagement?
- Which posts attract new followers?
- Which content generates meaningful conversations?
- Which visual formats perform best?
- Which topics should be explored further?

Do not make unsupported claims about why a post performed well. Clearly distinguish correlation, observed patterns, and hypotheses.

Future development: Instagram API integration for automatic analytics retrieval, subject to API access and platform permissions.

---

## 10. AI behavior and content quality

AI quality is fundamental. The application must not generate generic content that ignores the creator's identity.

The AI must always consider the creator's profile and approved strategy.

### Content generation rules

1. Avoid generic motivational quotes.
2. Avoid overly polished corporate language.
3. Avoid repetitive hooks.
4. Avoid obvious AI expressions and clichés.
5. Prefer specific, relatable, human storytelling.
6. Understand the difference between content designed for reach and content designed for community building.
7. Do not sacrifice authenticity for clickbait.
8. Adapt tone to the creator's personality.
9. Base recommendations on the audience's interests and frustrations.
10. Explain the strategic reasoning behind important recommendations.

The AI should be able to challenge a weak idea constructively and suggest stronger alternatives.

It should distinguish between:

- Content that attracts attention
- Content that generates engagement
- Content that builds trust
- Content that generates followers
- Content that supports monetization

These are different objectives and should not be treated as interchangeable.

---

## 11. Technical requirements

Before implementation:

1. Inspect the existing repository.
2. Identify the current framework, architecture, and dependencies.
3. Propose the application architecture.
4. Identify required external services and APIs.
5. Present a phased implementation plan.
6. Identify technical limitations, costs, and dependencies.

If no application exists, recommend an appropriate modern technology stack and explain the choice before implementation.

### Technical principles

- Modern responsive web application
- Desktop-first experience with mobile compatibility
- Clean, intuitive interface
- Reusable components
- Scalable architecture
- Secure authentication
- Persistent database storage
- Secure media upload and storage
- AI integration through an appropriate LLM API
- API keys stored securely on the server and never exposed in frontend code
- Appropriate authorization and project-level data isolation
- Input validation and error handling
- Loading, empty, success, and error states
- Accessible controls and keyboard-friendly interactions

### AI capabilities

The AI integration should support:

- Understanding project profiles
- Analyzing uploaded images
- Generating content angles
- Writing hooks and captions
- Generating slide-by-slide text
- Analyzing performance metrics

Use structured outputs where appropriate so generated content can be reliably rendered and edited by the UI.

Do not fake AI functionality with hardcoded responses. If credentials or external services are unavailable, implement the integration structure, document configuration, and clearly label any temporary mock mode.

### Suggested data entities

- Users
- Projects
- CreatorProfiles
- AudienceProfiles
- CreatorStrategies
- BrandIdentities
- DesignTemplates
- ContentProjects
- MediaAssets
- ContentSlides
- GeneratedHooks
- Captions
- ContentCalendar
- PerformanceMetrics

Use an appropriate relational data model with relationships between these entities. Ensure content, media, strategy, and design data are associated with the correct project and user.

---

## 12. UX and visual design direction

The application should feel like a premium creative SaaS product.

Reference points:

- Notion for organization
- Canva for visual editing
- Later for social media planning
- A modern AI workspace for content generation

The interface should be:

- Minimalist
- Elegant
- Intuitive
- Visually clean
- Easy to navigate
- Focused on the content creation workflow

Avoid clutter and unnecessary dashboards.

The most important user journey is:

**CREATE PROJECT → DEFINE STRATEGY → ESTABLISH VISUAL IDENTITY → CREATE CONTENT → GENERATE → PREVIEW → EDIT → EXPORT**

---

## 13. Development priorities

Do not build every feature simultaneously. Implement the application in phases.

### Phase 1 — Core MVP

Build:

1. Project creation and onboarding
2. Creator profile and target audience
3. AI-generated creator strategy
4. Brand identity and design system
5. Content creation workspace
6. Image uploads
7. AI image understanding
8. Content angle generation
9. Hook generation
10. Carousel text generation
11. Caption generation
12. Visual editor with editable text overlays
13. Multiple design templates
14. Image preview
15. PNG/JPEG export
16. Persistent storage of projects and content

The MVP must be usable from end to end. A user must be able to create a project, upload photographs, describe a story, generate content, apply a design system, edit the images, and export the final result.

### Phase 2 — Growth and planning

Build:

1. AI content strategist
2. Content pillar management
3. Content idea generator
4. Content calendar
5. Performance tracking
6. AI performance recommendations
7. Content history and reuse

### Phase 3 — Advanced features

Build:

1. Video editing and text overlays
2. Instagram API integration
3. Automatic analytics retrieval
4. Scheduling and publishing
5. Brand partnership management
6. Monetization tracking
7. Advanced AI recommendations based on historical performance

---

## 14. Additional roadmap opportunities

These features are valuable extensions. They should not delay a functional Phase 1 MVP.

### 14.1 Hook Performance Intelligence

Remember each published hook and its performance. Over time, identify which hook styles appear to work best for the creator's audience, such as:

- Controversial
- Funny
- Emotional
- Relatable
- Curiosity-driven

Base insights on actual performance history and avoid claiming causation without evidence.

### 14.2 Visual Feed Preview

Show how a new post will look next to the creator's previous nine posts. Help maintain a coherent feed, not just consistency within individual images.

### 14.3 AI Creative Director

Allow users to upload a photo and ask: **How would you design this?**

The AI should recommend:

- Font
- Color
- Text placement
- Text size
- Visual treatment

Recommendations should be based on the actual photograph and the project's design identity. Show a visual preview, not just written advice.

### 14.4 Content Gap Detector

Identify potential imbalances in the creator's content mix. For example, the creator may be publishing a lot of sports content but very little personal storytelling.

Recommend opportunities based on the approved strategy and actual content history.

### 14.5 Brand Partnership Readiness

Track follower growth, engagement, audience information, and content performance. Eventually, generate a professional media kit and identify brands aligned with the creator's positioning.

---

## 15. Acceptance criteria for the MVP

The MVP is not complete until this end-to-end workflow works:

1. I create a project called **Bianca Bologa Instagram**.
2. I describe my content interests, personality, and target audience.
3. I define my growth and monetization objectives.
4. The AI generates a creator strategy.
5. I review and approve the strategy.
6. I create a visual identity with saved fonts, colors, and typography rules.
7. I create a new content project.
8. I upload five photographs.
9. I describe the story behind the photographs.
10. The AI proposes several content angles.
11. I select one.
12. The AI generates hooks and slide text for the photographs.
13. The AI generates a caption and CTA.
14. I select a saved design system.
15. The application displays all five photographs with their respective editable text overlays.
16. I can edit the text, font, color, size, and positioning.
17. I can preview the complete carousel.
18. I export all five photographs in high quality.
19. I can return later and continue editing the same content project.

All generated content and design decisions must be saved.

---

## 16. Instructions to Claude Code

Act as a senior product engineer, UX/UI designer, and AI application architect.

I want you to build a real application, not just a prototype or a collection of static screens.

### Start by

1. Inspecting the repository and existing code.
2. Explaining the current architecture and dependencies.
3. Proposing the application architecture and technology choices.
4. Identifying external services, API keys, and configuration needed.
5. Presenting a phased implementation plan.
6. Identifying risks, limitations, and decisions that need my input.

Then implement **Phase 1 only**, step by step.

Do not move to Phase 2 before Phase 1 is functional and its acceptance criteria are met.

### Implementation expectations

- Use real AI integrations where possible.
- Never expose API keys in frontend code.
- Do not fake AI functionality with hardcoded responses.
- Make all buttons, forms, uploads, editors, and export functions work.
- Add useful validation and error handling.
- Persist user data and generated content.
- Use realistic sample data for testing.
- Document setup instructions, environment variables, and external dependencies.
- Add tests for important workflows and data handling.
- Keep the code modular and maintainable.

If a requirement is ambiguous or a technical decision has meaningful trade-offs, explain the options and ask me before making an irreversible decision. For routine implementation details, use sensible defaults and keep moving.

**The end result should make content creation easier, faster, more strategic, and visually consistent. The Content Studio must be genuinely useful to a creator every day.**

The AI should be a creative partner: it proposes, explains, and recommends, while the creator remains in control of the final hook, design, and story.
