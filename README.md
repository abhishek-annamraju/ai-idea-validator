# Entrepreneurial Investigator

**"Don't validate your idea. Investigate it."**

An interactive journey that helps someone take an idea — from a vague thought to
a clearer, evidence-backed understanding and a concrete next action. It is
deliberately **not** a business-plan generator, a validation checklist, a
questionnaire, or an "AI says your idea is 83% viable" dashboard. You explore an
idea by talking to different perspectives, gradually discovering evidence,
changing your assumptions, surfacing unknowns, and choosing who to talk to next.

The system helps you **form better beliefs — it never makes the decision for you.**

---

## Two modes

| 🌱 **Hobby** | 🚀 **Venture** |
| --- | --- |
| Side projects, weekend ideas, curiosity. Conversational, lightweight, encouraging, faster research. | Startups, serious bets, real investment. Rigorous, evidence-heavy, deeper research, contradiction hunting. |
| *"Let's explore this idea together."* | *"Let's investigate this properly before I commit."* |

Both modes run on the **same core system** with different depth and rigor. A
third **📈 Growth** mode is architected and selectable for future expansion.

---

## The experience

1. **Landing / home** — a persistent AI companion greets you ("Hey. Got an
   idea?"). Speak, type, or open an existing investigation. The headline strikes
   through *"Validate"* and cycles *Discuss · Investigate · Improve · Iterate*.
2. **New idea** — choose Hobby / Venture / Growth, then **capture** by speaking
   or typing naturally. The idea is structured live on the side, with every block
   labelled by provenance (you-said vs. AI-inference vs. assumption vs. unknown).
3. **The Idea Observatory** — your home base. A living node map (click a node
   to see what's behind it; before any evidence it shows your own take on
   users / problem / solution as dashed amber "untested" nodes, and the open
   questions that belong to each other part, all clearly separate from evidence), an
   **Evidence & Confidence map** (qualitative states, *not* a single viability
   score), open assumptions / unknowns / risks, an evidence ledger, a journey
   trail, and metrics. It sits over a heavily blurred photo of a study at night
   (`public/scenes/study-blur.webp`), so it has some atmosphere without pulling
   focus. The home and new-idea pages sit over a blurred version of the
   buddies' living room (`public/scenes/living-room-blur.webp`). The home hero
   shows Kai and Maya at your door, which is what happens once you share an idea.
4. **Conversations** — enter a persona's *environment* (a café, a lab, a dark
   investigation room) and talk. Each conversation ends with a **"That changed
   something"** Before / After reveal showing exactly what moved — never claiming
   anything was proven.
5. **Who's next**: after each conversation the system names the biggest
   remaining uncertainty and recommends a next perspective, but you always choose.
   The recommender picks who. Claude writes Nex's nudge from your idea and what
   has happened so far (`/api/nex`), and the recommender's own wording is the
   fallback.

---

## Product principles enforced in code

- **No single validation score.** The Confidence Map uses qualitative states
  (🟢🟡🟠🔴⚪) per dimension. An *Evidence Confidence* metric is shown but is
  explicitly framed as "how well-evidenced our beliefs are", **not** a
  probability of success (`computeConfidence` in `evidenceEngine.ts`).
- **Provenance everywhere.** Every statement is tagged: FACT / SOURCE /
  USER STATEMENT / AI INFERENCE / ASSUMPTION / SIMULATED PERSPECTIVE / UNKNOWN.
  An inference is never rendered as a fact (`types.ts`, `atoms.tsx`).
- **No hallucinated evidence.** The local reasoning engine never fabricates
  sources, statistics or competitors. Research personas mark external claims as
  UNKNOWN when live research isn't configured. Simulated personas (End User,
  Economic Buyer) are labelled as simulated, not customer validation.
- **The system never decides for you.** Personas inform and challenge; they never
  say "build this" / "don't build this".
- **PII protection** at every boundary — see below.

---

## Architecture

Config-driven and event-oriented so new personas are **configuration, not code**.

```
src/
  app/
    page.tsx                     Landing + home ("continue investigating")
    new/page.tsx                 Mode selection + voice/text capture (live structure)
    idea/[id]/page.tsx           The Idea Observatory (home base)
    idea/[id]/talk/[persona]/    Persona conversation experience
    api/converse/route.ts        Conversation endpoint (live model or local engine)
    api/research/route.ts        Web research endpoint (real sources or honest "unavailable")
  lib/
    types.ts                     Domain model (Idea, Evidence, Dimensions, Journey…)
    personas.ts                  PersonaDefinition[] — the whole cast, config-driven
    ideaCapture.ts               Live structured interpretation from natural language
    evidenceEngine.ts            Applies conversation results; computes confidence
    recommend.ts                 "Who to talk to next" from the biggest uncertainty
    conversation/                ConversationEngine (contract + honest fallback + live)
    research/engine.ts           ResearchEngine (real citations only, never fabricated)
    pii.ts                       PIIProtection layer (detect / redact / sanitize)
    metrics.ts                   Investigation KPIs; north star = time to next action
    store.ts                     Persistent IdeaState + JourneyState (zustand; your account in Neon when logged in)
  components/                    Companion, ObservatoryGraph, ConfidenceMap,
                                 PersonaChooser, BeforeAfter, StructuredIdeaPanel, …
```

### The persona system

Every persona is a `PersonaDefinition` (`lib/personas.ts`) carrying its role,
lens, tone, environment (gradient + props + dark flag), focus dimensions,
whether it performs research, whether it is a simulated perspective, the modes
it appears in, deterministic openers, and a model system prompt. All personas
inherit the **universal agent rules** (stick to the point, no hallucinations,
search when needed, stay in role, never decide for the user, protect PII, stay
confidential, be transparent). Adding a new persona is a single array entry — no
page or engine changes.

Included cast: **Your Close Buddies** (Kai & Maya, in person), **Remy** (your mentor, in person),
End User*, Economic Buyer*, Researcher, Tech Expert, Business Expert, Competitor,
Skeptic, Experiment Designer, and a domain-adaptive Domain Expert.
(*simulated perspectives.)

### Your phone: texts from the people in your investigation

Your phone comes with you (`components/ObservatoryPhone.tsx`). On the Observatory
it rests on the desk, peeking up from the bottom edge. In conversations it's
tucked in the bottom-left corner (a phone button on small screens), and an
iOS-style banner drops in whenever a text arrives. People text you at the moment
the journey calls for it:

1. **New idea**: the phone picks itself up and Kai & Maya's group chat plays out
   **turn by turn**, with typing dots between texts: they've read it, react in
   character, and say they're coming over this evening.
2. **While they're over** (after you've said a couple of things), Remy, your mentor,
   texts offering to meet, pointing at one open thread. That's the banner mid-hangout.
3. **You reply** ("On my way soon 🏃" / "Tomorrow works 👍"): Remy answers, and
   the thread gets a "Head to the café →" link.

Every text is written by Claude from your actual idea, the open questions, what
you've said in the ongoing conversation and what changed in your last one
(`/api/messages`, structured `{message, tone, purpose}`), then sanitised: max 3
bubbles, no links or private details, nothing that breaks the illusion
("AI agent", "persona", …), and **always an emoji**. Anything that fails gets a
very short generic text. Messages are stored on the idea as `InvestigationMessage`
(`lib/types.ts`). Senders come from configuration (the buddy cast, plus any
persona with a `contact` entry), and trigger logic lives in `lib/messages.ts`.

### Saying goodbye

When you're done with Kai & Maya, press **"👋 Gotta go meet Remy"**. You say
so, they each say a quick goodbye with a parting nudge, then the doorstep
**"Bye-bye! 👋"** scene plays (`public/scenes/farewell.webp`), then the Before/After
of what changed, and finally a "Go meet Remy" button. Any persona can have
this: `environment.farewell` in `lib/personas.ts` (conversation action `farewell`).

### Your close buddies

The first conversation is a visit: **Kai and Maya ring your doorbell** (an
arrival scene — "Let them in"), then you talk it through on the sofa, in a cozy
living room that becomes the app's background. Three friends, no fixed order, and not
everyone answers every time: the app decides each turn's shape
(`lib/conversation/turnShape.ts`). Usually just one of them replies while the
other listens; sometimes the other chips in with a tiny reaction ("fair 😂",
"👆"); only now and then do both make a point. Whoever you address by name
answers. The shape is given to the model and enforced on what comes back. They already know your pitch, so they open by reacting to it.

It's a **hangout, not a chat log** (`components/HangoutStage.tsx`). Kai and Maya
are big on screen, each with a speech bubble over their head that fills in at
an unhurried speaking pace (about 55ms a character, each word easing in), followed
by a pause of up to 4.5s so you can take the line in before anyone else speaks. Whoever talks wears the face for
that line. The other one
*reacts* (Kai side-eyes Maya's enthusiasm, Maya laughs at Kai's side-eye; see
`lib/hangout.ts`). While they're mulling over what you said they get a "hmm… 💭"
thought cloud, never "typing…". What you said stays in view, and the full
back-and-forth is in a "Conversation so far" drawer. The characters scale with the
window height, and the message box is pinned to the bottom so it's always on
screen. On phones, one bubble strip sits above both of them.

- **Kai — the chef, your gut check.** Sarcastic, practical, a little
  pessimistic, allergic to hype. *"Okay… but who is paying for this?"* — and,
  when he's won over, *"Fine. I hate that I like this."*
- **Maya — the tech & business analyst, your bullshit detector.** Warm, sharp,
  spots the assumption you skipped. *"That's an assumption, right? Let's not
  accidentally turn it into a fact."*

They disagree with each other, they're allowed to be wrong, and they don't know
market facts — when they don't know, they say "we should check". **Nex** stays
the investigator, quietly taking notes in the corner. Every line carries one of
30 facial expressions (`lib/buddies.ts`, sprites in `public/buddies/`).

It's all configuration: the cast and their voices live in `lib/buddies.ts`; any
persona can get an arrival scene and a photo backdrop via
`environment.arrival` / `environment.backdropImage` in `lib/personas.ts`
(images in `public/scenes/`).

### Remy, your mentor (at the café)

**Remy** is a worldly generalist in his early sixties: he's been an entrepreneur,
worked in government and across all kinds of organisations, and follows
technology, AI, economics and world events closely. Not an industry specialist:
his strength is breadth, pattern recognition, good questions and second-order
thinking. You meet him the same way you meet your buddies, **in person**: an
arrival scene ("Remy's already here ☕" — `public/scenes/cafe-arrival.webp`), then
the same stage (no chat log, no "typing…") over the café backdrop
(`public/scenes/cafe.webp`), with 15 expressions of his own (`REMY_FACES` in
`lib/buddies.ts`, sprites in `public/buddies/remy/`).

- **How he talks:** starts like a person, not a questionnaire ("Alright. Tell me
  how you're seeing it."); listens, reflects, notices one thing, then asks one
  good question or reframes ("Perhaps you're not really selling automation.
  Perhaps you're selling capacity."). Short turns, often no question at all.
- **The question underneath the question:** vague words ("every", "exactly",
  "simple"), hidden assumptions, and jumps from problem to solution that skip
  behaviour, incentives, adoption, economics and consequences. *"And then what
  happens?"*
- **Never the idea-killer, never an oracle:** he challenges by asking, admits "I
  don't know" / "I might be wrong", and never states current facts from memory
  ("That's a research question, not a memory question.").
- **Knows when someone else would help more** and says so, without pushing:
  the persona's `referrals` map questions to the End User, Economic Buyer, Tech
  Expert, Researcher, Domain Expert, Business Expert or Skeptic.

**Natural stopping points** (any persona): a reply can carry a `suggestion`
(`refer` someone else, or `pause` when you're circling). Once they've finished
saying it, an offer appears: **Keep talking · See what changed · Talk to …**.
There's no timer and no forced ending; the offer is only ever an offer.

Remy is configuration, not special UI: the persona (`id: "mentor"`, so saved ideas
and texts keep working) has `cast: ["remy"]`, a `profile` character sheet and
`referrals` in `lib/personas.ts`; any persona with a single-member cast gets the
in-person stage. Live replies are structured `{lines: [{emotion, text}], referTo,
stoppingPoint}` and clamped to his faces and referral list; the offline engine
(`lib/conversation/fallback.ts`) plays him honestly without a key. He's
recommended right after the buddies' visit, or when the evidence pulls both ways.

### The Research Triplets (Naya, Aarini & Vera)

You don't click "Research": you **visit the Research Triplets' office**
(`/idea/[id]/research`). Their full personas live in `lib/research/team.ts`:

- **🌱 Naya** (Problem & Need), *the Human Detective*: "Let me understand the
  people." She notices the gap between what people say and what they do.
- **💼 Aarini** (Business & Competition), *the Market Detective*: "Let me follow
  the money." She never stops at the obvious competitor.
- **🔬 Vera** (Technology & Operations), *the Reality Detective*: "Let me try to
  break it." She breaks an idea into its real-world dependencies before
  believing it.

They're triplets, not three consultants. Naya finds the human truth, Aarini
the commercial truth, Vera the practical truth, and they build on each other's
findings.

It's **in person, like your buddies' place and Remy's café**:
- "Knock, knock 🚪" at their door (`public/scenes/research-arrival.webp`), then
  their office (`research-office.webp`).
- The three of them are on the same stage as the other in-person scenes
  (`HangoutStage`, now for one, two or three people). Each has 8 expressions of
  her own (`TRIPLET_FACES`, sprites in `public/buddies/{naya,aarini,vera}/`), and
  the other two react while one speaks.
- Speech bubbles appear at speaking pace. There's no chat log and no "typing".

Then:

1. **The meeting.** They've read everything already (`buildResearchContext`),
   so they don't quiz you. Naya says in one line what they understood; they
   lay out the plan (the joint signal scan, then each triplet's part, shown on
   a "Their plan" card); and they ask one question: anything you'd change, add
   or drop? Additions become priorities for whoever owns them; "skip …" drops
   that plan item (`planFeedback`, `startResearch(…, skip)`). Then they tell
   you it takes a while and that you don't have to wait: go anywhere in the
   app, and they'll text you. Come back and they look up and say hi, with the
   board below; there's no second knock at the door. If you stay, the page
   scrolls down to the board once they've got going.
   - **A checkpoint after the signal scan**: they stop, Naya tells you it's
     in ("Have a read… tell us when to keep going"), you get a text if you're
     elsewhere, and the page takes you to the scan. Ask them anything about
     it; nothing more happens until you press "Go ahead, keep digging →" (or
     just say "keep going"). Then they split up to their own desks.
   - **Time left**: "⏱ About 3 min left", estimated from how long their
     missions have actually taken so far (`estimateRemainingMs`).
   - **"⏸ Pause your research, I have some queries"**: nothing new starts
     (the one in their hands finishes), they put their pens down and listen;
     "▶ Resume research" sends them back to it (`pauseResearch` /
     `resumeResearch`).
2. **Background research.** The joint **🛰️ Signal scan** comes first (all three
   together), then your questions, then each triplet's own beat. A runner in the
   root layout (`components/research/ResearchRunner.tsx`) keeps them working
   anywhere in the app and resumes after reloads. A lease stops two tabs from
   duplicating work.
3. **Streaming discovery.** The **Research Director** (`lib/research/director.ts`)
   works through each mission's results:
   - It deduplicates, links findings across the three, and spots contradictions
     and rabbit holes.
   - It ranks findings by **information value**.
   - It streams them into the Observatory (the map and "What I know so far") and
     updates progress by milestone.
   - Their board fills in below the stage: the signal scan, each triplet's desk,
     moments when they connect findings, and rabbit holes (Investigate / Later).
4. **Notifications** (`lib/research/notify.ts`) are texts from them, only for
   material moments, and each opens straight into the discovery.
5. **Top 6 → full investigation → summary.** Each part offers next actions.
6. **Talk to them on the stage** at any point. Questions go to whoever owns
   them (or `@Naya` / `@Aarini` / `@Vera`), and "Can you check …" becomes new
   work.

**No hallucination: enforced in code, not just in prompts**
(`lib/research/grounding.ts`, `disciplineFinding`, `groundFinding`):
- Only sources the web search actually **cited** count as evidence. Pages it
  merely looked at are listed in the research trail, never used as evidence.
- A sourced finding must carry a **verbatim excerpt** from what that source was
  cited for, and every number in it must appear in that excerpt. Otherwise it
  loses its source.
- Without a source, a finding can't be a fact, and unsourced numbers,
  companies and prices are dropped, never guessed.
- Everything the triplets *say* (meeting, answers, their exchanges, rabbit
  holes) is checked too. A line that introduces a number or link that isn't in
  what they know isn't said.
- Sourced findings show "What the source says: '…'" with a link.

**Live vs. offline.** With `ANTHROPIC_API_KEY` and `ENABLE_WEB_RESEARCH=1`, each
mission runs as two internal workers (`lib/research/live.ts`, via
`/api/research/team`): a web-search worker that gathers cited notes, then an
extraction worker that turns them into findings, team moments and rabbit holes.
They're separate requests so each stays within serverless time limits.

Searches follow the research playbook (`docs/research-playbook.md`; the working
rules are in `lib/research/playbook.ts`). A mission's search runs as layers side
by side, each its own request, and together they're one complete search: the
signal scan runs open-web discovery, where people talk (Reddit, LinkedIn,
forums), reviews and workarounds, trend, and a contradiction search; later
missions run their researcher's own source ecosystem plus a challenge layer.

With a key but no web search, the team reasons from your notes. With neither, the
offline team (`lib/research/fallback.ts`) still holds the meeting, plans, works
and answers. It says plainly that it can't see the outside world, and turns every
open question into exactly what would settle it.

### One-on-one conversations feel like texting

With the other personas, replies arrive one text at a time behind a typing
indicator; long answers are split into separate bubbles; you can cut in mid-reply; and every
agent follows a "talk, don't interview" rule — react, share a take, at most one
question per turn.

### The conversation engine

`ConversationEngine` has one wire contract (`conversation/contract.ts`) and two
implementations:

- **Local reasoning engine** (`fallback.ts`) — deterministic, honest, works with
  **no API key**. It reasons only about the user's own words and the idea's
  structure, and never fabricates external facts.
- **Live engine** (`live.ts`) — used when `ANTHROPIC_API_KEY` is set. Uses the
  official Anthropic SDK (`lib/ai/claude.ts`): `messages.parse` with Zod schemas
  for the buddies' `{speaker, emotion, text}` bursts and for Before/After results.
  Enum-like fields are sanitised in code (unknown faces are inferred from the
  text; "fact"/"source" claims are downgraded to inferences), and it **degrades to
  the local engine** on any error, refusal or unusable output.

### Research

`api/research` performs web research **only** when `ANTHROPIC_API_KEY` **and**
`ENABLE_WEB_RESEARCH=1` are set, returning real citations. Otherwise it returns
an explicit "unavailable" result and the UI keeps the relevant questions marked
Unknown — it never invents evidence.

### PII protection

`lib/pii.ts` detects and redacts emails, phone numbers, financial/account
numbers, government IDs, API keys, passwords, IPs and street addresses. User text
is redacted **on the client** before it leaves the device, and **again on the
server** before it can reach any external model or search query (defence in
depth). The capture screen also warns the user when it notices PII. When logged in,
ideas (with their conversations and research) are stored in **your account in
Postgres (Neon)**, readable only through your own login; without login set up
(local development) they stay in the browser.

---

## Running

```bash
npm install
npm run dev        # http://localhost:3000
```

The app is **fully functional with no configuration** — it runs the honest local
reasoning engine (this is what "Structured locally (no AI key configured)" means
on the capture screen). The persona conversations, the idea-capture **Start**
step, and research all upgrade to real **Claude** reasoning the moment a key is
present. To enable it, copy `.env.example` to `.env.local` and set:

```
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-haiku-4-5               # optional: small jobs (default)
ANTHROPIC_CONVERSATION_MODEL=claude-haiku-4-5  # optional: chats with buddies, Remy, the triplets (default)
ANTHROPIC_SEARCH_MODEL=claude-haiku-4-5        # optional: the triplets' web searches (default)
ANTHROPIC_RESEARCH_MODEL=claude-sonnet-5       # optional: the triplets' research write-up (default)
ENABLE_WEB_RESEARCH=1                          # optional; enables real web search (1/true/yes/on)
ANTHROPIC_WEB_SEARCH_TOOL=                     # optional; "dynamic" = slower filtered search (cites less)
```

**Chats are cache-friendly.** The API keeps no memory between calls, so each
reply resends the persona, the idea and the chat so far. The system prompt
never changes within a conversation, the chat history is cache-marked at its
end, and each turn's stage direction comes after that mark; so every turn's
history is an exact prefix of the next and is read from cache at 10% of the
price, once the prompt passes the model's caching minimum (Sonnet 5: 1,024
tokens, i.e. from the second message; Haiku 4.5: 4,096). Caches last 5 minutes
between messages.

**Is web search actually working?** Open `/api/research/check` for the
configuration, or `/api/research/check?run=1` to run one small fixed test
search and get the exact result or error (the key is never shown). Web search
must be allowed for your Anthropic organization, and each mission's search has
to finish inside the research route's 60s limit: the search step has its own
50s budget with no retries, and anything that fails is shown on the board
("⚠️ … came back without citable sources: the web search took too long and
timed out") and logged as `[research] web search failed: …`. It never pretends
there was no access.

### Login (invite-only)

The whole app sits behind a login once `AUTH_SECRET` and a Postgres database
are configured (on Vercel: connect a **Neon** database from Storage →
Marketplace; whichever of the variables it adds, `DATABASE_URL`, `POSTGRES_URL`,
`POSTGRES_URL_NON_POOLING`…, is picked up automatically, and
`/api/research/check` shows which). There's no public sign-up:

1. Set `AUTH_SECRET` (32+ random characters, e.g. `openssl rand -base64 32`),
   `ADMIN_USERNAME` and `ADMIN_PASSWORD` (10+ characters) in Vercel, and deploy.
2. Log in with those. The first login creates you as the admin; the password
   is stored as a salted scrypt hash in the `app_users` table (created
   automatically). While the two variables are set, exactly those credentials
   always work (if you change `ADMIN_PASSWORD` in Vercel and redeploy, the
   stored password follows). You can then delete `ADMIN_PASSWORD`.
3. At **/account** (👤 on the home page) add people: a strong password is
   generated and shown once for you to pass on. You can reset passwords and
   remove people; everyone can change their own password.

Details: sessions are signed, httpOnly cookies that last 14 days; changing or
resetting a password ends that person's other sessions; five wrong passwords
lock an account for 15 minutes; the middleware (`src/middleware.ts`) guards
every page and API, and on Vercel it fails closed if login isn't configured.
**Your ideas live in your account** (`app_ideas`, one JSON document per idea,
plus `app_idea_order`), so they follow you to any browser, computer or Vercel
address. Only changed ideas are saved, a moment after each change; failed saves
retry, and if your ideas can't be loaded nothing is saved (so an empty screen
can't overwrite them). Ideas a browser still holds from before are moved into
your account the first time you log in there, then removed from the browser.
Ideas left on an old deployment link (which runs old code) can be brought over
from `/account` → "Import ideas from a backup": on the old link, open the
browser console and run
`copy(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("ei-idea-store-v1") && !k.endsWith("claimed-by"))))`,
then paste it there.

### Token usage statistics (hidden /admin)

Every Claude and OpenAI call records its token counts (input, output, cache
read/write, web searches, audio seconds) in the same Postgres database
(`usage_events`, created automatically), never the prompts or replies. Each
call is attributed to the **user** and **login session** (from the session
cookie), the **idea**, the **conversation or research session** and the
**persona** (tagged by the app via `x-ei-*` headers, see `lib/usageTags.ts`),
and the **agent** that made it (`conversation`, `idea-capture`, `phone-texts`,
`research:meeting/search/extract/ask` with the triplet speaking, etc.). The
idea's headline (PII-redacted) is stored too, so ideas are readable there.

Admins can open **/admin** (not linked anywhere; anyone else gets a 404) for
totals and tables by user, login session, idea, person you talked to, agent
and voice, conversation/research session, model, and the latest calls, over
24 hours, 7 or 30 days, or all time. Dollar figures are estimates from list
prices (`lib/usage/prices.ts`); "≥" means some calls had no known price.

### Voice: speech → text → Claude

Every place you can speak (describing your idea on `/new`, and each turn with
Kai & Maya or any persona) works in two steps: your speech is **transcribed
first**, then the text goes to Claude exactly as if you'd typed it.

- **With `OPENAI_API_KEY` set** (server-side only), the browser records a short
  clip (up to 3 minutes, ~1 MB) and `POST /api/transcribe` sends it to OpenAI's
  `gpt-transcribe` (`/v1/audio/transcriptions`, language auto-detected). The key
  never reaches the browser and the app stores no audio. On `/new` the words land
  in your draft for you to check before **Start**; in a conversation they're sent
  as your turn straight away.
- **Without it**, the browser's built-in speech recognition is used (Chrome,
  Edge, Safari); in browsers without it, the mic button is hidden and typing
  works as normal.
- The transcript takes the usual privacy path: PII is flagged on `/new` and
  redacted before anything is sent to Claude.

```
OPENAI_API_KEY=sk-...
OPENAI_TRANSCRIBE_MODEL=gpt-transcribe   # optional
```

Running on **Claude Code on the web**? The key isn't attached by default — add
`ANTHROPIC_API_KEY` (and optionally `ENABLE_WEB_RESEARCH=1`) as an **environment
variable** on the session's environment, then restart. Nothing else changes: the
same agents that run today on the local engine will start calling the model.

### Scripts

```bash
npm run typecheck   # tsc --noEmit
npm run build       # next production build
npm run test        # vitest (PII, evidence engine, idea capture, engine honesty)
```

---

## Quality & accessibility

- TypeScript throughout; strict mode.
- SSR / hydration-safe (store reads are guarded; verified with zero console/
  hydration errors across the full journey on a mobile viewport).
- Responsive from phone width up; the design has a 16px side gutter and no
  horizontal scroll.
- `prefers-reduced-motion` is globally respected (all idle/breathing/floating
  animation is CSS-driven and damped under reduced motion).
- Keyboard-visible focus states; semantic roles; the decorative Observatory graph
  has an accessible text summary and a parallel accessible Confidence Map.
- Warm editorial / scientific palette (~75% neutral, ~15% ink/navy, ~10% accent),
  with semantic accent tokens (evidence = teal, assumption = amber, risk = coral,
  economics = moss, AI/primary = indigo, human = terracotta, skeptic = charcoal).

---

## Current limitations & recommended next steps

- **Saving is last-write-wins per idea**: editing the same idea in two tabs or
  devices at the same moment keeps whichever saved last.
- **Growth mode** is architected and selectable but uses the shared flow; next:
  Growth-specific personas (e.g. Existing Customer, Channel Owner) and levers.
- **Evidence graph** relationships are modelled in `types.ts`; the UI currently
  renders the dimension/confidence view. Next: an explicit node-link graph view
  of Idea → Evidence → Source with `supports` / `contradicts` edges.
- **Experiments** can be designed via the Experiment Designer; next: a full
  experiment tracker (run → record result → updated belief → next experiment).
- **Live voice** uses the Web Speech API where supported (Chromium-based
  browsers); text is a first-class fallback everywhere.
- **Real research** requires an Anthropic key with server-tool access; without it
  the app stays honest rather than guessing.
