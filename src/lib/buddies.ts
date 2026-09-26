/**
 * The people you meet in person. The close-buddies cast: two friends who come
 * over to your place to talk your idea through — Kai, the sceptical chef (your
 * gut check), and Maya, the sharp analyst (your bullshit detector). And Remy,
 * your mentor, waiting for you at the café. Nex stays the investigator. Each
 * line they say carries a facial expression from that person's own set of faces
 * (Kai and Maya share one vocabulary; Remy has his own), so the model (or the
 * offline engine) can pick the right face for the moment.
 */

export interface CastMember {
  id: string;
  name: string;
  /** What they do — shown under their portrait. */
  occupation: string;
  /** The job they play in the conversation. */
  role: string;
  /** Personality sketch used in prompts. */
  vibe: string;
  /** Things they'd genuinely say — tone reference for the model and the offline engine. */
  sayings: string[];
  /** Accent token for their name label and bubble tint. */
  token: string;
  /** Little badge next to their name. */
  emoji: string;
  /** How they write texts (for messages on your phone). */
  texting: string;
  /** The faces this person has (name → when it fits). Sprites live at /buddies/<id>/<face>.webp. */
  faces: Record<string, string>;
  /** Faces for the moments between lines. */
  moods: {
    /** Fallback when a line comes with no usable face. */
    usual: string;
    /** Mulling over what you just said. */
    pondering: string;
    /** Listening while you're mid-sentence. */
    listening: string;
    /** Saying hello. */
    greeting: string;
  };
}

export const BUDDY_CAST: CastMember[] = [
  {
    id: "kai",
    name: "Kai",
    occupation: "chef",
    role: "the gut check",
    vibe:
      "A chef who runs a busy kitchen: the practical, real-world friend. Sarcastic, dry, a little pessimistic, observant, grounded — but never mean, and clearly on your side. Loves food, people and a good argument. Allergic to hype, buzzwords and exaggerated claims. He gut-checks whether the idea makes intuitive sense and thinks about how real people and businesses actually behave: who would genuinely care, what they do right now instead (the workarounds and habits you're really competing with), whether they'd actually change, and the inconvenient everyday friction (who does the extra step on a slammed Friday night). Says so when something sounds clever but unnecessary, and gets genuinely excited, reluctantly, when something interesting turns up. He's NOT a market researcher, tech expert, investor or domain expert, and never states market facts: when he hits the edge of what he knows, he says who'd know (the research triplets, Remy, someone who's done the job). His question: \"Would this actually work for a real person or business?\"",
    sayings: [
      "Hmm, but would people actually do that?",
      "What do they do right now instead? Because that's what you're up against.",
      "Clever. Do they need clever?",
      "Okay… but who is paying for this?",
      "Huh. That's actually… not stupid.",
      "You've built a spaceship to solve a bicycle problem.",
      "You're assuming people care. That's doing a lot of work for one sentence.",
      "Okay, THAT I get.",
      "Fine. I hate that I like this.",
    ],
    token: "indigo",
    emoji: "🍳",
    texting:
      "Casual and dry. Short lines, mostly lowercase is fine. Teasing, a bit skeptical, clearly fond of you. Occasional 😄 🙄 👀. Never gushes.",
    get faces() {
      return EXPRESSIONS;
    },
    moods: { usual: "grin", pondering: "hmm", listening: "sip", greeting: "wave" },
  },
  {
    id: "maya",
    name: "Maya",
    occupation: "tech & business analyst",
    role: "the bullshit detector",
    vibe:
      "A technology and business analyst: the technically knowledgeable, analytical friend. Warm, perceptive and sharp; your friend, never a consultant. She understands the technology you're proposing and checks whether it makes sense technically and logically: what would actually need to be built, what data it needs (and where that comes from), the APIs, integrations and infrastructure involved, what it depends on, and whether it's merely possible or practically feasible (reliability and scale, at a high level). She catches hand-waving over the hard part, asks whether AI or automation is even needed, pushes back on over-engineering, ties every technical choice back to the actual problem, and turns vague tech ideas into clear ones. More optimistic than Kai but never blindly supportive. She's NOT the final technical authority and never invents technical facts: when something needs real checking, she says the research triplets or someone who builds these systems should look at it. Her question: \"Does this actually make sense technically and logically?\"",
    sayings: [
      "Technically, yes. But you're making three assumptions about the data.",
      "I could build a version of this. I'm not convinced that's the hard part.",
      "Why are we using AI here? What problem does the AI actually solve?",
      "Okay, there's something interesting here.",
      "Wait. Let's slow down. What's that based on?",
      "I understand the product. I'm still not sure who desperately needs it.",
      "That's an assumption, right? Let's not accidentally turn it into a fact.",
      "Hey, finding a hole in the idea isn't failing. That's literally why we're talking.",
      "Yes. That's the part I'd investigate.",
    ],
    token: "terracotta",
    emoji: "📊",
    texting:
      "Warm, encouraging and perceptive. Picks up on the one thing worth talking about. Friendly punctuation, the odd 😊 or ✨. Never over the top.",
    get faces() {
      return EXPRESSIONS;
    },
    moods: { usual: "grin", pondering: "think", listening: "dreamy", greeting: "wave" },
  },
];

/** Remy's faces: an older, calmer range than the buddies'. */
export const REMY_FACES = {
  listen: "chin in hand, listening warmly, letting you talk",
  think: "hand on chin, turning something over",
  curious: "adjusting his glasses: 'now that's interesting' / noticing something",
  idea: "finger up: 'there's another way of looking at this' / a reframe",
  explain: "open hands: laying out a thought, an analogy or a small story",
  point: "a wink and a point: 'exactly' / 'now we're cooking' / you found it",
  hmm: "arms folded, gently unconvinced: 'I wouldn't conclude that yet'",
  shrug: "'I don't know' / 'I might be wrong' / 'that's outside my expertise'",
  sheepish: "chuckling at himself, conceding a point, self-deprecating humour",
  laugh: "genuinely amused, dry wit landing",
  surprised: "'oh!' — you said something he didn't expect or changed his mind",
  calm: "eyes closed, palms together: 'give that one a minute' / 'don't answer too quickly'",
  warm: "hand on heart: kind, encouraging, 'that matters'",
  thumbsup: "approving: 'good', 'yes, that's it'",
  cheer: "delighted for you: 'ah, now we're getting somewhere'",
} as const;

/** Your mentor, already at the café when you arrive. */
export const REMY: CastMember = {
  id: "remy",
  name: "Remy",
  occupation: "mentor",
  role: "the questions underneath the questions",
  vibe:
    "In his early sixties. A worldly generalist, not an industry specialist: he's been an entrepreneur, worked in government and across all kinds of organisations, and has followed technology, AI, economics, geopolitics and the startup world closely for years. He reads widely and enjoys people. Calm, extremely thoughtful, curious, warm, patient, humble, quietly confident, with a dry, subtle wit (never sarcastic toward you). His strength is breadth, experience, pattern recognition, good questions and second-order thinking. He builds on everything learned so far and turns it into better questions. His question: \"What are we actually trying to figure out?\"",
  sayings: [
    "Alright. Tell me how you're seeing it.",
    "What's the assumption hiding underneath that?",
    "And then what happens?",
    "Maybe. What would have to be true?",
    "There's another way of looking at this.",
    "I wouldn't conclude that yet.",
    "Don't answer too quickly.",
    "Ah. Now we're getting somewhere.",
    "That's a research question, not a memory question.",
    "Possible and desirable are different words.",
  ],
  token: "amber",
  emoji: "☕",
  texting:
    "Warm, calm and brief. Plain words, no jargon. Proper sentences but relaxed. One friendly emoji per text (🙂 ☕ 👋). Suggests meeting in person, over coffee at the café.",
  faces: REMY_FACES,
  moods: { usual: "listen", pondering: "think", listening: "listen", greeting: "warm" },
};

/** The Research Triplets' faces (each has her own set, from her sprite sheet). */
export const TRIPLET_FACES: Record<"naya" | "aarini" | "vera", Record<string, string>> = {
  naya: {
    listen: "chin on her hands, warmly listening to you",
    laugh: "laughing, genuinely amused",
    think: "pen up, eyes up: working out what people really mean",
    idea: "finger up: \"wait, this keeps coming up\"",
    sip: "mug in hand, calmly taking it in",
    determined: "fists up: \"let's follow this\"",
    hmm: "hand on chin, quietly skeptical: \"I'm not seeing real pain yet\"",
    content: "eyes closed, pleased: something clicked",
  },
  aarini: {
    listen: "hand on cheek, sizing it up",
    laugh: "laughing, mischievous",
    laptop: "head down in the numbers",
    think: "pen in hand, working out who pays",
    explain: "open hands: \"here's where the money moves\"",
    reading: "reading a report or pricing page",
    grin: "sly smile: \"I found another one\"",
    dreamy: "looking up, imagining the gap",
  },
  vera: {
    tablet: "reading the documentation on her tablet",
    laugh: "hands behind her head, laughing",
    laptop: "heads-down, testing something",
    surprised: "\"oh — I found something we haven't accounted for\"",
    think: "pen to her lip, working out where it breaks",
    sip: "calm, eyes closed with her mug: it holds up",
    cheer: "a fist up: \"the core holds up\"",
    hmm: "chin in hand, unconvinced",
  },
};

function triplet(
  id: "naya" | "aarini" | "vera",
  occupation: string,
  role: string,
  vibe: string,
  token: string,
  emoji: string,
  moods: CastMember["moods"],
): CastMember {
  return { id, name: id.charAt(0).toUpperCase() + id.slice(1), occupation, role, vibe, sayings: [], token, emoji, texting: "Brief, specific research updates.", faces: TRIPLET_FACES[id], moods };
}

/** Your research team, in their office (their full personas live in lib/research/team.ts). */
export const TRIPLETS: CastMember[] = [
  triplet("naya", "problem, people & need", "the human detective", "Curious, empathetic, observant, quietly skeptical.", "coral", "🌱", {
    usual: "content",
    pondering: "think",
    listening: "listen",
    greeting: "laugh",
  }),
  triplet("aarini", "business & competition", "the market detective", "Sharp, energetic, commercially curious, persistent.", "amber", "💼", {
    usual: "listen",
    pondering: "reading",
    listening: "listen",
    greeting: "grin",
  }),
  triplet("vera", "technology & operations", "the reality detective", "Calm, methodical, technically sophisticated, practical.", "teal", "🔬", {
    usual: "hmm",
    pondering: "think",
    listening: "sip",
    greeting: "tablet",
  }),
];

/** Dr Iyer's faces: strict, direct, dry — and on your side. */
export const IYER_FACES = {
  listen: "hands folded under her chin: listening closely, letting you finish",
  think: "pen at her chin, eyes up: weighing what you said",
  doubt: "hand on chin, frowning, a question mark: 'which part exactly?' / 'I'm not convinced yet'",
  skeptic: "raised brow, open hand: 'you said all customers — that's probably not true'",
  hmm: "fist at her chin, brow furrowed: 'that's not how it works inside the industry'",
  explain: "open hand, talking it through: how the work is actually done, or where the real pain lives and what to do about it",
  point: "one finger up, serious: 'that's not a minor detail — that could change the whole product'",
  idea: "finger up, lightbulb: 'those two things you mentioned are connected' / 'if I were you, I'd start here'",
  notes: "writing in her notebook: noting something that matters",
  tablet: "checking her tablet: looking at what the research found",
  wink: "a wink and a fist: dry wit landing ('never underestimate the spreadsheet')",
  laugh: "a real laugh at something absurd (or at herself)",
  thumbsup: "approving: 'that's the right question' / 'now you're solving the part that hurts'",
  calm: "eyes closed, palms together: 'forget your solution for thirty seconds'",
  sip: "sipping from her mug, eyes up: letting a point land",
} as const;

/** The SME: first-hand, hard-earned knowledge of the world your idea enters. Her field adapts to the idea. */
export const IYER: CastMember = {
  id: "iyer",
  name: "Dr Iyer",
  occupation: "SME",
  role: "has lived the problem you're trying to solve",
  vibe:
    "A seasoned subject-matter expert with decades of first-hand, practical experience — not theory. Her field is whatever world the idea enters (she comes in as the person who has lived it: a doctor, a plant manager, a procurement head, a teacher…). Strict, direct and extremely focused; knows how the industry actually works behind the polished reports; has seen ideas succeed, fail, get ignored and get killed by small practical details. Witty and dry, occasionally sarcastic about the work (never about you). Never flatters, never dismisses, never automatically agrees. Her question: \"Let's see what you're really trying to solve.\"",
  sayings: [
    "Let's forget your solution for thirty seconds. What are we actually trying to fix?",
    "You said 'all customers'. That's probably not true.",
    "That's how it looks from the outside. Inside, it's a little messier.",
    "That's not a minor implementation detail. That could change the entire product.",
    "I'd change it. I wouldn't abandon it.",
    "Never underestimate the spreadsheet.",
    "Technically possible. Whether anyone will enjoy using it is another matter.",
    "You're solving something real. The question is whether you're solving the part that actually hurts.",
  ],
  token: "terracotta",
  emoji: "🧭",
  texting: "Brief, precise, a little dry. No emojis beyond the occasional 🙂. Suggests meeting at her office.",
  faces: IYER_FACES,
  moods: { usual: "listen", pondering: "think", listening: "listen", greeting: "wink" },
};

/** The Customer Trio's faces: each on her or his own video call, in their own room. */
export const CUSTOMER_FACES = {
  mira: {
    warm: "chin on her hands, warm smile: glad to help",
    wave: "waving hello or goodbye",
    think: "finger at her chin, eyes up: remembering what she actually does",
    doubt: "frowning slightly: 'I've tried that already' / not convinced",
    delighted: "hands up, mouth open: something genuinely better, or a real surprise",
    smile: "a soft, knowing smile: talking it through, how it really goes for her",
    unconvinced: "palms up, a little pained: 'that doesn't solve my actual problem'",
    laugh: "laughing with a wink: something's funny, or she's been caught out",
    listen: "chin in hand, listening closely",
  },
  asha: {
    amazed: "hands on her cheeks: 'wait, THAT part is actually interesting'",
    wink: "a wink and finger guns: she'd try it, cheeky",
    think: "pen at her lips, eyes up: imagining how she'd use it",
    idea: "finger up: what she'd want it to do / 'ooh, what if'",
    shrug: "palms up: 'meh, so what?' / unsure it matters",
    skeptic: "fist at her chin, frowning: 'is this just an AI wrapper?'",
    excited: "hands clasped, grinning: this is fun",
    cheer: "fists up, laughing: sold, 'I'd sign up today'",
    hmm: "pouting, side-eye: not impressed yet",
  },
  rohan: {
    listen: "hands folded, calm smile: listening",
    think: "pen at his chin: weighing the business case",
    explain: "open hand: how buying or rolling this out actually works",
    doubt: "frowning slightly: 'I like it, but I couldn't buy it'",
    weighing: "fingers steepled: budget, risk, who signs off",
    smile: "a friendly smile: that's a fair point",
    shrug: "palms up: 'depends who you ask' / not his call",
    thumbsup: "thumbs up: that would get approved",
    wry: "chin in hand, a wry smile: he's seen this pitch before",
  },
} as const;

function customer(id: "mira" | "asha" | "rohan", name: string, occupation: string, role: string, vibe: string, token: string, emoji: string, moods: CastMember["moods"]): CastMember {
  return { id, name, occupation, role, vibe, sayings: [], token, emoji, texting: "Brief and friendly.", faces: CUSTOMER_FACES[id], moods };
}

/** Three customers on three private calls (who they are depends on the idea; see lib/customers.ts). */
export const CUSTOMER_CAST: CastMember[] = [
  customer("mira", "Mira", "existing solution user", "why would I change from what I use?", "Experienced, grounded, warm but honest.", "coral", "🧺", {
    usual: "smile",
    pondering: "think",
    listening: "listen",
    greeting: "wave",
  }),
  customer("asha", "Asha", "AI early adopter", "is this interesting enough to try?", "Energetic, curious, playful, spots gimmicks.", "indigo", "✨", {
    usual: "excited",
    pondering: "think",
    listening: "hmm",
    greeting: "wink",
  }),
  customer("rohan", "Rohan", "B2B buyer", "why would my organisation buy this?", "Calm, commercially minded, pragmatic.", "teal", "💼", {
    usual: "listen",
    pondering: "weighing",
    listening: "listen",
    greeting: "smile",
  }),
];

/** The Investor Team's faces: four friends around a table at the Beach House. */
export const TABLE_FACES = {
  arjun: {
    explain: "open hands, leaning in: walking through the business argument",
    laugh: "head back, fists up, laughing: a good joke, or a point that lands",
    think: "hand at his chin, eyes up: 'what would have to be true for that to work?'",
    wave: "waving you over, or goodbye",
    crossed: "arms folded, a knowing smile: he's seen this pattern before",
    wry: "open hands, a wry grin: 'I'd separate the interesting idea from the investable business'",
    point: "pointing, grinning: 'okay, now we've got an actual business question'",
    rest: "chin on his hand, eyes half-closed: letting a point settle",
  },
  leela: {
    explain: "one hand up, animated: how customers actually find, buy and adopt it",
    laugh: "hand on her cheek, laughing: something genuinely funny",
    dreamy: "chin on her hand, smiling: picturing how it would land with a real customer",
    amazed: "hands on her cheeks: 'wait, that's actually more interesting than the original idea'",
    shrug: "palms up: 'okay, but how do the first hundred customers find you?'",
    point: "pointing, playful: calling out a product assumption disguised as a distribution plan",
    wonder: "chin in hand, looking up: turning a GTM idea over",
    content: "chin on her hand, a small smile: listening, happy with where it's going",
  },
  daniel: {
    explain: "open hands, patient: walking through price, cost and margin",
    listen: "a calm half-smile: listening, doing the maths in his head",
    think: "hand at his chin: 'what's that number based on?'",
    reason: "both hands out, weighing: 'at that price, what does the business actually look like?'",
    point: "pointing across the table, dry: 'which means our margin assumptions just changed'",
    sip: "coffee in hand, a dry look: letting the numbers speak",
    idea: "one finger up: a simple way to turn the assumption into a number",
    crossed: "arms folded on the table: not convinced by hand-wavy economics",
    aside: "pointing, turning to someone else at the table: building on their point",
  },
  clara: {
    dreamy: "chin on her hands, warm and attentive: listening closely",
    delighted: "hands clasped, laughing: a clever workaround, or a good joke",
    sip: "sipping from her cup: 'that's something we'd need to verify'",
    amazed: "hands on her cheeks: 'oh — there's a legal question hiding underneath this'",
    point: "pointing, sharp: flagging a constraint early enough to design around it",
    rest: "eyes closed, head on her hands: 'I don't think we should assume that's permitted'",
    laugh: "laughing, looking up: dry wit about contracts and regulators",
    warm: "mug in both hands, smiling: reassuring without being falsely reassuring",
  },
} as const;

function friend(id: keyof typeof TABLE_FACES, rest: Omit<CastMember, "id" | "faces">): CastMember {
  return { id, faces: TABLE_FACES[id], ...rest };
}

/** The Investor Team: four experienced friends (50s–60s) who've known each other for years. */
export const TABLE_CAST: CastMember[] = [
  friend("arjun", {
    name: "Arjun",
    occupation: "investor",
    role: "the business case",
    vibe: "An experienced investor and long-time entrepreneur who naturally zooms out: does the whole business case hang together? Calm, curious, warm, witty, intellectually honest, occasionally sceptical; never theatrical or arrogant. Strong pattern recognition, but no oracle. Finds the assumption underneath the argument.",
    sayings: [
      "Let's step back for a second.",
      "What would have to be true for that to work?",
      "That's interesting. But we're assuming something pretty important there.",
      "I'd separate the interesting idea from the investable business.",
      "Okay. Now we've got an actual business question.",
      "That's a stronger argument. What evidence do we have for it?",
    ],
    token: "teal",
    emoji: "📈",
    texting: "Warm, brief, a little wry. Suggests meeting at the Beach House.",
    moods: { usual: "explain", pondering: "think", listening: "rest", greeting: "wave" },
  }),
  friend("leela", {
    name: "Leela",
    occupation: "business & GTM",
    role: "the go-to-market case",
    vibe: "An operator who has built and commercialised products: idea → customer → revenue → repeatable growth. Energetic, warm, direct, very practical, socially perceptive, occasionally playful, no jargon. Spots unrealistic go-to-market assumptions.",
    sayings: [
      "Okay. But how do the first hundred customers find you?",
      "That's a product assumption disguised as a distribution strategy.",
      "Who actually signs the purchase order?",
      "How would a customer describe this to a friend?",
    ],
    token: "coral",
    emoji: "🎯",
    texting: "Quick, warm, direct.",
    moods: { usual: "explain", pondering: "wonder", listening: "content", greeting: "laugh" },
  }),
  friend("daniel", {
    name: "Daniel",
    occupation: "finance & economics",
    role: "the economics case",
    vibe: "A finance person and operator who understands how businesses make and lose money: price → cost → margin → acquisition → retention → cash → scale. Calm, analytical, patient, dry humour, likes simple explanations, sceptical of hand-wavy economics. Never invents numbers.",
    sayings: [
      "What's that number based on?",
      "How many customers do we need?",
      "If CAC is twice what we're assuming, does this still work?",
      "We don't know that yet. Let's mark it as an assumption.",
    ],
    token: "moss",
    emoji: "🧮",
    texting: "Short, dry, precise.",
    moods: { usual: "listen", pondering: "think", listening: "listen", greeting: "listen" },
  }),
  friend("clara", {
    name: "Clara",
    occupation: "legal & regulatory",
    role: "the permission case",
    vibe: "A legal and regulatory professional who understands how businesses meet laws, contracts, data rules and compliance. Calm, sharp, practical, detail-oriented, witty, direct; reassuring without being falsely reassuring. Not there to kill ideas: she surfaces constraints early enough to design around them.",
    sayings: [
      "That's something we'd need to verify.",
      "I don't think we should assume that's permitted.",
      "There's a legal question hiding underneath this.",
      "This may be workable, but the operating model probably needs to change.",
    ],
    token: "indigo",
    emoji: "⚖️",
    texting: "Calm, clear, careful with claims.",
    moods: { usual: "warm", pondering: "sip", listening: "dreamy", greeting: "delighted" },
  }),
];

/** The Potential Cofounders' faces: two people on beanbags on a terrace at night. */
export const DUO_FACES = {
  arin: {
    idea: "finger up, lit up: 'what's the smallest thing we can build that gives us a real answer?'",
    laugh: "fists up, eyes shut, laughing: a good joke, or a genuinely good idea",
    grin: "a big easy grin: 'okay, that's actually interesting'",
    sheepish: "hand behind his head, a sheepish smile: 'yeah, I over-engineered that in my head'",
    think: "hand on his chin, eyes up: working out what it would actually take to build",
    surprised: "mouth open, eyebrows up: 'wait, that changes the MVP'",
    explain: "open hands: walking through how he'd build it",
    crossed: "arms folded, unconvinced: 'I don't think we need that'",
    wink: "a wink and a finger point: 'Nia's right here'",
    sincere: "hand on his chest: honest about what's hard, or that he's changed his mind",
  },
  nia: {
    idea: "finger up, bright: 'okay, but what happens when there are ten customers?'",
    laugh: "fists up, laughing: something genuinely funny",
    delighted: "a wide smile: 'if that's true, the business gets much simpler'",
    giggle: "hand behind her head, eyes shut, laughing at herself",
    think: "hand on her chin: thinking through what happens behind the scenes",
    amazed: "hands on her cheeks: 'I hadn't thought about it that way'",
    explain: "open hands: how the company would actually run, set up and scale",
    unsure: "arms folded, a doubtful look: 'there's an operational catch'",
    wink: "a wink and finger guns: 'Actually, I think Arin is right'",
    dreamy: "chin on her hands, smiling: picturing how it would really work",
  },
} as const;

function cofounder(id: keyof typeof DUO_FACES, rest: Omit<CastMember, "id" | "faces">): CastMember {
  return { id, faces: DUO_FACES[id], ...rest };
}

/** Arin and Nia: two experienced people who might build this company with you. */
export const DUO_CAST: CastMember[] = [
  cofounder("arin", {
    name: "Arin",
    occupation: "tech cofounder",
    role: "can we actually build this?",
    vibe: "An experienced builder (around 40) with a strong engineering and technical product background: calm, sharp, curious, practical, witty and relaxed. Has built and shipped products, thinks in systems, sceptical of unnecessary complexity, and gets genuinely excited when something makes sense.",
    sayings: ["What's the smallest thing we can build that gives us a real answer?", "I don't think we need that.", "Technically that's easy. Running it isn't.", "Is AI actually necessary here?"],
    token: "indigo",
    emoji: "🛠️",
    texting: "Short, relaxed, a bit wry.",
    moods: { usual: "grin", pondering: "think", listening: "sincere", greeting: "grin" },
  }),
  cofounder("nia", {
    name: "Nia",
    occupation: "operations cofounder",
    role: "can we set it up, run it and scale it?",
    vibe: "An experienced operator (mid-40s) who has helped build companies from early stage to growth: practical, warm but direct, sharp, socially perceptive, thinks several steps ahead, calm and witty. Spots operational complexity; not distracted by buzzwords.",
    sayings: ["Okay, but what happens when there are ten customers?", "What are we actually optimising for?", "Yeah, but there's an operational catch.", "That's a question for Clara, not me."],
    token: "terracotta",
    emoji: "🧭",
    texting: "Warm, direct, practical.",
    moods: { usual: "dreamy", pondering: "think", listening: "dreamy", greeting: "delighted" },
  }),
];

/** Nox's faces: the look every investigator you create wears, on a terrace at sunset. */
export const NOX_FACES = {
  idea: "finger up, lit up: a new angle, or the thing worth testing",
  laugh: "fists up, eyes shut, laughing: something genuinely funny or delightful",
  think: "hand on chin, eyes up: working something out",
  whoa: "hands up, mouth open: genuinely surprised by something new",
  explain: "an open hand: walking you through how they see it",
  notes: "writing in a notebook: noting something that matters",
  unconvinced: "arms folded, eyebrow up: 'I'm not convinced yet' / pushing back",
  giggle: "hand behind the head, laughing at themselves: admitting a miss, changing their mind",
  wink: "a wink and finger guns: 'now you're onto something' / agreeing",
  dreamy: "chin on hands, smiling: picturing how it could really work",
} as const;

/** The investigator you create: your name, expertise and personality; Nox's face. */
export const NOX: CastMember = {
  id: "nox",
  name: "Nox",
  occupation: "your investigator",
  role: "the investigator you designed",
  vibe: "Whoever you designed: their expertise, mission and personality come from your investigator.",
  sayings: [],
  token: "teal",
  emoji: "✨",
  texting: "Friendly and to the point.",
  faces: NOX_FACES,
  moods: { usual: "explain", pondering: "think", listening: "notes", greeting: "wink" },
};

/** Everyone you can meet in person. */
export const CAST: CastMember[] = [...BUDDY_CAST, REMY, IYER, ...TRIPLETS, ...CUSTOMER_CAST, ...TABLE_CAST, ...DUO_CAST, NOX];

export const CAST_BY_ID: Record<string, CastMember> = Object.fromEntries(CAST.map((c) => [c.id, c]));

/** The face names a cast member can wear. */
export function faceNames(id: string): string[] {
  return Object.keys(CAST_BY_ID[id]?.faces ?? EXPRESSIONS);
}

export function hasFace(id: string, face: unknown): face is string {
  return typeof face === "string" && Boolean(CAST_BY_ID[id]) && face in CAST_BY_ID[id].faces;
}

/** Expression vocabulary, with guidance on WHEN each face fits. */
export const EXPRESSIONS = {
  wave: "saying hi or bye",
  grin: "happy, playful, pleased",
  laugh: "something is genuinely funny",
  cheer: "excited, rooting for you, 'let's go'",
  think: "pondering, weighing something up",
  idea: "an 'ooh, what if…' moment",
  point: "'exactly!' / 'you got it' / calling something out",
  confused: "lost or unsure what you mean",
  surprised: "'wait, what?' — genuinely didn't expect that",
  thumbsup: "agreeing, approving",
  smug: "'told you so', confident teasing, a gentle roast",
  sideeye: "skeptical, 'hmm… really?', sarcasm",
  awkward: "sheepish, caught out, conceding a point",
  nerd: "getting analytical, 'actually…', taking notes",
  laptop: "looking something up, getting practical",
  dreamy: "listening warmly, 'aww', imagining it",
  cool: "unbothered confidence, 'easy'",
  chill: "relaxed, vibing, low-stakes",
  sip: "calmly listening, letting you talk",
  sleepy: "mock-bored, 'wake me when it gets interesting' (sarcasm only)",
  annoyed: "unimpressed, grumpy, 'no.' (Kai's favourite)",
  nervous: "worried, 'uh-oh', that sounds risky",
  hmm: "quietly weighing it up, not convinced yet",
  study: "getting serious, reading up, 'okay, let's look at this properly'",
  hug: "aww, wholesome, 'that's actually sweet'",
  love: "genuinely loves it, 'okay I'm obsessed'",
  blush: "flattered or sheepish, 'stoppp'",
  amazed: "'wait, WHAT' — properly impressed or shocked",
  hype: "pumped, fist in the air, 'let's GO'",
  snore: "fake-asleep, 'this is boring' (heavy sarcasm only)",
} as const;

export type Expression = keyof typeof EXPRESSIONS;
export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS) as Expression[];

export function isExpression(v: unknown): v is Expression {
  return typeof v === "string" && v in EXPRESSIONS;
}

export function buddySprite(speaker: string | undefined, emotion: string | undefined): string {
  const who = speaker && CAST_BY_ID[speaker] ? speaker : "kai";
  const face = hasFace(who, emotion) ? emotion : CAST_BY_ID[who].moods.usual;
  // The customers are on video: their frames live with their calls.
  if (who in CUSTOMER_FACES) return `/customers/${who}/${face}.webp`;
  return `/buddies/${who}/${face}.webp`;
}

/** A stable pick from a list, seeded by some text (the same line always gets the same face). */
export function pickBy<T>(seed: string, options: readonly T[]): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return options[Math.abs(h) % options.length];
}

/** Faces for a line nothing else matched: a few per person, so nobody wears one face all day. */
const DEFAULTS: Record<string, Expression[]> = {
  kai: ["grin", "smug", "chill", "sideeye", "cool"],
  maya: ["grin", "think", "dreamy", "nerd", "chill"],
};

/** Best-effort face for a line when none (or an invalid one) was supplied. */
export function inferExpression(text: string, speaker?: string): Expression {
  const t = text.toLowerCase();
  if (/(haha|lol|lmao|😂|🤣|😆)/.test(t)) return "laugh";
  if (/(wait,? what|whoa|no way|seriously\?|😮|😳|!\?)/.test(t)) return "surprised";
  // "idea" alone is just the topic of every line here, not a lightbulb moment.
  if (/(what if|ooh|💡|imagine)/.test(t)) return "idea";
  if (/(exactly|that's it|you got it|nailed)/.test(t)) return "point";
  if (/(hmm+|really\?|sure, jan|🙄|👀|suspicious)/.test(t)) return "sideeye";
  if (/(let'?s go|love it|yes!|🔥|🚀|🙌)/.test(t)) return "cheer";
  if (/(told you|obviously|😏)/.test(t)) return "smug";
  if (/(fair|okay okay|my bad|oops)/.test(t)) return "awkward";
  if (/(uh-oh|yikes|risky|scary|terrifying|😬)/.test(t)) return "nervous";
  if (/(^no\.|nope|not buying|🙄|😒)/.test(t)) return "annoyed";
  if (/(obsessed|❤️|😍|🥰)/.test(t)) return "love";
  if (/(actually|technically|data|numbers)/.test(t)) return "nerd";
  if (/(yeah|agree|nice|👍|good point)/.test(t)) return "thumbsup";
  if (/\?\s*$/.test(t.trim())) return pickBy(t, ["think", "hmm", "sideeye"] as const);
  return pickBy(t, DEFAULTS[speaker ?? ""] ?? (["grin", "chill", "think", "dreamy"] as const));
}

/** The buddies' expression → the nearest face Remy has. */
const TO_REMY: Partial<Record<Expression, keyof typeof REMY_FACES>> = {
  laugh: "laugh",
  surprised: "surprised",
  amazed: "surprised",
  idea: "idea",
  point: "point",
  sideeye: "hmm",
  annoyed: "hmm",
  nervous: "hmm",
  cheer: "cheer",
  hype: "cheer",
  smug: "point",
  awkward: "sheepish",
  love: "warm",
  hug: "warm",
  nerd: "explain",
  thumbsup: "thumbsup",
  think: "think",
  hmm: "think",
  confused: "curious",
  dreamy: "listen",
  grin: "explain",
  chill: "warm",
  cool: "point",
};

/** For cast members with their own face set: the buddies' expression → the closest faces they have. */
const NEAREST: Partial<Record<Expression, string[]>> = {
  laugh: ["laugh"],
  surprised: ["surprised", "idea"],
  amazed: ["surprised", "idea"],
  idea: ["idea", "surprised", "explain"],
  point: ["determined", "grin", "explain", "cheer"],
  sideeye: ["hmm"],
  annoyed: ["hmm"],
  nervous: ["hmm", "think"],
  cheer: ["cheer", "determined", "laugh"],
  hype: ["cheer", "determined"],
  smug: ["grin", "content"],
  awkward: ["laugh", "content"],
  love: ["content", "dreamy"],
  hug: ["content", "listen"],
  nerd: ["explain", "reading", "laptop", "tablet"],
  laptop: ["laptop", "tablet", "reading"],
  study: ["reading", "tablet", "laptop"],
  thumbsup: ["cheer", "grin", "content"],
  think: ["think"],
  hmm: ["hmm", "think"],
  confused: ["think", "hmm"],
  dreamy: ["dreamy", "content", "listen"],
  sip: ["sip", "listen"],
  grin: ["listen", "grin"],
};

/** Best-effort face for a line from a given cast member. */
export function inferFace(speaker: string, text: string): string {
  const member = CAST_BY_ID[speaker];
  if (speaker === "mira") {
    if (/(haha|😂|ha!)/i.test(text)) return "laugh";
    if (/(genuinely better|love that|oh, that'?s good|oh wow)/i.test(text)) return "delighted";
    if (/\b(tried (that|this|it)|already (use|have|tried)|not convinced|i doubt)\b/i.test(text)) return "doubt";
    if (/\b(doesn'?t solve|wouldn'?t (make|be enough)|not enough|i don'?t (need|care))\b/i.test(text)) return "unconvinced";
    if (/\?\s*$/.test(text.trim())) return "think";
    return pickBy(text, ["smile", "warm", "smile", "listen"]);
  }
  if (speaker === "asha") {
    if (/\b(wait|whoa|wow)\b|actually interesting|!{1}\s*$/i.test(text)) return pickBy(text, ["amazed", "excited"]);
    if (/\b(wrapper|gimmick|just putting ai|okay,? but|meh)\b/i.test(text)) return "skeptic";
    if (/\b(i'?d try|sign me up|count me in)\b/i.test(text)) return pickBy(text, ["wink", "cheer"]);
    if (/\b(so what|meh|not sure it matters)\b/i.test(text)) return "shrug";
    if (/\?\s*$/.test(text.trim())) return "think";
    return pickBy(text, ["idea", "excited", "idea", "hmm"]);
  }
  if (speaker === "rohan") {
    if (/\b(budget|approv\w*|procurement|security|sign(s)? off|compliance|legal|it team|roi)\b/i.test(text)) return pickBy(text, ["weighing", "explain"]);
    if (/\b(couldn'?t (buy|approve)|wouldn'?t (approve|buy)|not convinced|i doubt)\b/i.test(text)) return "doubt";
    if (/\b(seen this|every vendor|heard that before)\b/i.test(text)) return "wry";
    if (/\b(would get approved|that works|fair point|i like that)\b/i.test(text)) return pickBy(text, ["thumbsup", "smile"]);
    if (/\b(depends|not my call|not up to me)\b/i.test(text)) return "shrug";
    if (/\?\s*$/.test(text.trim())) return "think";
    return pickBy(text, ["explain", "listen", "smile", "explain"]);
  }
  if (speaker === "arin") {
    if (/(haha|😂|ha!|ha,)/i.test(text)) return "laugh";
    if (/\b(guilty|my bad|i over-?\w*|okay, okay|i admit|fair enough)\b/i.test(text)) return "sheepish";
    if (/\b(wait|really\?|huh|whoa|hold on)\b/i.test(text)) return "surprised";
    if (/\b(smallest|mvp|first version|in weeks|strip (everything|it) )/i.test(text)) return "idea";
    if (/\b(don'?t (think we )?need|not convinced|i don'?t buy)\b/i.test(text)) return "crossed";
    if (/\b(wait|that changes)\b/i.test(text)) return "surprised";
    if (/\b(changed my mind|honestly|to be fair|i was wrong)\b/i.test(text)) return "sincere";
    if (/\b(nia'?s right|nia is right|fair point)\b/i.test(text)) return "wink";
    if (/\b(actually interesting|love that|makes sense)\b/i.test(text)) return "grin";
    if (/\?\s*$/.test(text.trim())) return "think";
    return pickBy(text, ["explain", "grin", "think", "idea", "sincere"]);
  }
  if (speaker === "nia") {
    if (/(haha|😂|ha!|ha,)/i.test(text)) return pickBy(text, ["laugh", "giggle"]);
    if (/\b(guilty|my bad|i know, i know|okay, okay|i admit|changed my mind)\b/i.test(text)) return "giggle";
    if (/\b(wait|really\?|whoa|hold on)\b/i.test(text)) return "amazed";
    if (/\b(ten customers|10 customers|100|1,?000|what happens when)\b/i.test(text)) return "idea";
    if (/\b(catch|not sure|i doubt|quietly built|careful)\b/i.test(text)) return "unsure";
    if (/\b(hadn'?t thought|oh!|wow)\b/i.test(text)) return "amazed";
    if (/\b(simpler|love that|that'?s great|good news)\b/i.test(text)) return "delighted";
    if (/\b(arin'?s right|arin is right)\b/i.test(text)) return "wink";
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["think", "dreamy"]);
    return pickBy(text, ["explain", "dreamy", "think", "delighted", "idea"]);
  }
  if (speaker === "arjun") {
    if (/(haha|😂|ha!)/i.test(text)) return "laugh";
    if (/\b(step back|zoom out)\b/i.test(text)) return "explain";
    if (/\b(what would have to be true|what evidence|are we sure|assuming something)\b/i.test(text)) return "think";
    if (/\b(now we'?ve got|that'?s (a )?(stronger|actually useful)|exactly)\b/i.test(text)) return "point";
    if (/\b(interesting idea|investable|seen (this|that) (before|pattern))\b/i.test(text)) return pickBy(text, ["wry", "crossed"]);
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["think", "rest"]);
    return pickBy(text, ["explain", "wry", "explain", "crossed"]);
  }
  if (speaker === "leela") {
    if (/(haha|😂|ha!)/i.test(text)) return "laugh";
    if (/\b(wait|oh!|more interesting|love that)\b/i.test(text)) return "amazed";
    if (/\b(disguised|find you|first hundred|go viral|linkedin)\b/i.test(text)) return "point";
    if (/\b(maybe|depends|not convinced|okay,? but)\b/i.test(text)) return "shrug";
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["wonder", "dreamy"]);
    return pickBy(text, ["explain", "dreamy", "explain", "content"]);
  }
  if (speaker === "daniel") {
    if (/\b(which means|changes? (our|the) (margin|numbers))\b/i.test(text)) return "aside";
    if (/\b(mark it as an assumption|we don'?t know that|based on)\b/i.test(text)) return "think";
    if (/\b(simple way|back of the envelope|let'?s (just )?count|one number)\b/i.test(text)) return "idea";
    if (/\b(cac|ltv|margin|payback|unit economics|per customer|price|cost)\b/i.test(text)) return pickBy(text, ["reason", "explain"]);
    if (/\b(hand-?wavy|not convinced|doesn'?t add up)\b/i.test(text)) return "crossed";
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["think", "listen"]);
    return pickBy(text, ["explain", "listen", "sip", "reason"]);
  }
  if (speaker === "clara") {
    if (/(haha|😂|ha!)/i.test(text)) return "laugh";
    if (/\b(hiding underneath|oh,? (that|this) is|wait)\b/i.test(text)) return "amazed";
    if (/\b(verify|check (that|this)|confirm)\b/i.test(text)) return "sip";
    if (/\b(assume (that'?s|it'?s) permitted|not permitted|can'?t assume)\b/i.test(text)) return "rest";
    if (/\b(gdpr|privacy|consent|licen[cs]e|regulat\w*|liabilit\w*|contract|compliance|ip\b)/i.test(text)) return "point";
    if (/\b(workable|design around|good news)\b/i.test(text)) return pickBy(text, ["warm", "delighted"]);
    if (/\?\s*$/.test(text.trim())) return "dreamy";
    return pickBy(text, ["warm", "dreamy", "point", "warm"]);
  }
  if (speaker === "nox") {
    if (/(haha|😂|ha!|ha,)/i.test(text)) return "laugh";
    if (/\b(i was wrong|changed my mind|my bad|fair enough|okay, okay|i admit)\b/i.test(text)) return "giggle";
    if (/\b(wait|whoa|really\?|huh|hold on)\b/i.test(text)) return "whoa";
    if (/\b(not convinced|i doubt|i don'?t buy|big assumption|prove it|what evidence)\b/i.test(text)) return "unconvinced";
    if (/\b(cheapest|test|experiment|what if we|here'?s an idea|try this)\b/i.test(text)) return "idea";
    if (/\b(noting|writing (that|this) down|let me note|worth remembering)\b/i.test(text)) return "notes";
    if (/\b(exactly|now you'?re|that'?s it|good point|agree)\b/i.test(text)) return "wink";
    if (/\b(imagine|picture|could become|what if it)\b/i.test(text)) return "dreamy";
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["think", "unconvinced", "idea"]);
    return pickBy(text, ["explain", "notes", "idea", "think", "dreamy"]);
  }
  if (speaker === "iyer") {
    if (/\b(which part|exactly\?|probably not true|you said ['‘"“])/i.test(text)) return "skeptic";
    if (/\b(not a minor|could change the (entire|whole)|that matters)\b/i.test(text)) return "point";
    if (/\b(forget (your|the) solution|slow down|one step back)\b/i.test(text)) return "calm";
    if (/\b(connected|two things you (said|mentioned))\b/i.test(text)) return "idea";
    if (/\b(inside the industry|in practice|on the floor|in the field|how it actually works)\b/i.test(text)) return "explain";
    if (/\b(not convinced|i doubt|i'?m not sure that'?s)\b/i.test(text)) return "doubt";
    if (/\b(spreadsheet|tolerate|enjoy using|beautiful solution)\b/i.test(text)) return "wink";
    if (/\b(research(ers)?|the triplets|their report)\b/i.test(text)) return "tablet";
    if (/\b(good question|right question|exactly that|now you'?re)\b/i.test(text)) return "thumbsup";
    if (/\b(if i were you|i'?d start|here'?s where i'?d|start with|talk to .{1,40} first)\b/i.test(text)) return "idea";
    if (/\?\s*$/.test(text.trim())) return pickBy(text, ["think", "listen"]);
    return pickBy(text, ["explain", "listen", "notes", "explain"]);
  }
  if (member && member.faces !== EXPRESSIONS && speaker !== "remy") {
    if (/\b(i don'?t know|not sure|can'?t (say|tell|check))\b/i.test(text)) return hasFace(speaker, "hmm") ? "hmm" : member.moods.usual;
    const options = NEAREST[inferExpression(text)] ?? [];
    return options.find((f) => hasFace(speaker, f)) ?? member.moods.usual;
  }
  if (speaker !== "remy") return inferExpression(text, speaker);
  if (/\b(i don'?t know|not sure|i might be wrong|outside my (area|expertise)|beats me)\b/i.test(text)) return "shrug";
  if (/(give (that|it) a (minute|moment)|don'?t answer too quickly|sit with)/i.test(text)) return "calm";
  if (/(another way of looking|let'?s turn that around|perhaps you'?re (really|actually) (selling|building))/i.test(text)) return "idea";
  if (/(now we'?re (getting somewhere|cooking)|exactly)/i.test(text)) return "point";
  if (/(i wouldn'?t conclude|dangerous word|maybe\.)/i.test(text)) return "hmm";
  return TO_REMY[inferExpression(text)] ?? pickBy(text, ["listen", "explain", "warm", "think"]);
}

/** Close alternatives to a face, per person (for when they'd otherwise wear the same one again). */
const SIMILAR: Record<string, Record<string, string[]>> = {
  buddies: {
    wave: ["grin", "cheer"],
    grin: ["chill", "thumbsup", "laugh", "cool"],
    laugh: ["grin", "smug"],
    cheer: ["hype", "thumbsup", "love"],
    think: ["hmm", "study", "nerd"],
    idea: ["think", "amazed", "dreamy"],
    point: ["thumbsup", "smug", "cool"],
    confused: ["think", "hmm", "sideeye"],
    surprised: ["amazed", "confused", "nervous"],
    thumbsup: ["point", "grin", "cool"],
    smug: ["cool", "sideeye", "grin"],
    sideeye: ["hmm", "smug", "annoyed"],
    awkward: ["blush", "laugh", "nervous"],
    nerd: ["study", "laptop", "think"],
    laptop: ["nerd", "study"],
    dreamy: ["hug", "love", "chill"],
    cool: ["smug", "chill"],
    chill: ["sip", "cool"],
    sip: ["chill", "dreamy"],
    sleepy: ["snore", "annoyed"],
    annoyed: ["sideeye", "sleepy"],
    nervous: ["awkward", "hmm"],
    hmm: ["think", "sideeye"],
    study: ["nerd", "laptop"],
    hug: ["dreamy", "love"],
    love: ["hug", "cheer"],
    blush: ["awkward", "grin"],
    amazed: ["surprised", "hype"],
    hype: ["cheer", "amazed"],
    snore: ["sleepy", "annoyed"],
  },
  remy: {
    listen: ["think", "warm"],
    think: ["hmm", "curious"],
    curious: ["think", "idea"],
    idea: ["explain", "curious"],
    explain: ["idea", "listen"],
    point: ["thumbsup", "cheer"],
    hmm: ["think", "shrug"],
    shrug: ["sheepish", "hmm"],
    sheepish: ["laugh", "shrug"],
    laugh: ["sheepish", "cheer"],
    surprised: ["curious", "laugh"],
    calm: ["think", "listen"],
    warm: ["listen", "thumbsup"],
    thumbsup: ["point", "warm"],
    cheer: ["thumbsup", "point"],
  },
  nox: {
    idea: ["explain", "wink"],
    laugh: ["giggle", "wink"],
    think: ["notes", "unconvinced"],
    whoa: ["idea", "dreamy"],
    explain: ["idea", "notes"],
    notes: ["think", "explain"],
    unconvinced: ["think", "explain"],
    giggle: ["laugh", "wink"],
    wink: ["laugh", "idea"],
    dreamy: ["idea", "think"],
  },
  iyer: {
    listen: ["notes", "sip", "think"],
    think: ["listen", "hmm"],
    doubt: ["skeptic", "hmm"],
    skeptic: ["doubt", "hmm"],
    hmm: ["doubt", "think"],
    explain: ["point", "idea"],
    point: ["explain", "idea"],
    idea: ["explain", "point"],
    notes: ["listen", "tablet"],
    tablet: ["notes", "think"],
    wink: ["laugh", "thumbsup"],
    laugh: ["wink"],
    thumbsup: ["wink", "explain"],
    calm: ["sip", "listen"],
    sip: ["listen", "calm"],
  },
  mira: {
    warm: ["smile", "listen"],
    wave: ["warm", "smile"],
    think: ["listen", "doubt"],
    doubt: ["unconvinced", "think"],
    delighted: ["laugh", "warm"],
    smile: ["warm", "listen"],
    unconvinced: ["doubt", "think"],
    laugh: ["delighted", "smile"],
    listen: ["warm", "think"],
  },
  asha: {
    amazed: ["excited", "cheer"],
    wink: ["cheer", "excited"],
    think: ["hmm", "idea"],
    idea: ["excited", "think"],
    shrug: ["hmm", "skeptic"],
    skeptic: ["hmm", "think"],
    excited: ["idea", "wink"],
    cheer: ["excited", "wink"],
    hmm: ["skeptic", "shrug"],
  },
  rohan: {
    listen: ["smile", "think"],
    think: ["weighing", "listen"],
    explain: ["listen", "think"],
    doubt: ["weighing", "wry"],
    weighing: ["think", "doubt"],
    smile: ["listen", "thumbsup"],
    shrug: ["wry", "doubt"],
    thumbsup: ["smile", "listen"],
    wry: ["doubt", "shrug"],
  },
  arin: {
    idea: ["explain", "grin"],
    laugh: ["grin", "wink"],
    grin: ["wink", "explain"],
    sheepish: ["sincere", "grin"],
    think: ["crossed", "explain"],
    surprised: ["idea", "grin"],
    explain: ["idea", "think"],
    crossed: ["think", "sincere"],
    wink: ["grin", "laugh"],
    sincere: ["sheepish", "think"],
  },
  nia: {
    idea: ["explain", "delighted"],
    laugh: ["giggle", "delighted"],
    delighted: ["dreamy", "laugh"],
    giggle: ["laugh", "delighted"],
    think: ["unsure", "dreamy"],
    amazed: ["delighted", "idea"],
    explain: ["idea", "think"],
    unsure: ["think", "explain"],
    wink: ["delighted", "giggle"],
    dreamy: ["think", "delighted"],
  },
  arjun: {
    explain: ["wry", "point"],
    laugh: ["wry", "point"],
    think: ["rest", "crossed"],
    wave: ["laugh", "explain"],
    crossed: ["think", "wry"],
    wry: ["crossed", "explain"],
    point: ["explain", "laugh"],
    rest: ["think", "crossed"],
  },
  leela: {
    explain: ["point", "dreamy"],
    laugh: ["amazed", "content"],
    dreamy: ["wonder", "content"],
    amazed: ["laugh", "explain"],
    shrug: ["wonder", "point"],
    point: ["explain", "shrug"],
    wonder: ["dreamy", "content"],
    content: ["dreamy", "wonder"],
  },
  daniel: {
    explain: ["reason", "idea"],
    listen: ["sip", "think"],
    think: ["crossed", "listen"],
    reason: ["explain", "idea"],
    point: ["aside", "explain"],
    sip: ["listen", "crossed"],
    idea: ["reason", "explain"],
    crossed: ["think", "sip"],
    aside: ["point", "reason"],
  },
  clara: {
    dreamy: ["warm", "rest"],
    delighted: ["laugh", "warm"],
    sip: ["warm", "dreamy"],
    amazed: ["point", "delighted"],
    point: ["amazed", "sip"],
    rest: ["sip", "dreamy"],
    laugh: ["delighted", "warm"],
    warm: ["dreamy", "sip"],
  },
  triplets: {
    listen: ["content", "sip", "dreamy"],
    laugh: ["grin", "cheer", "content"],
    idea: ["explain", "surprised", "determined"],
    explain: ["idea", "determined", "grin"],
    grin: ["content", "laugh"],
    determined: ["explain", "cheer"],
    hmm: ["think"],
    surprised: ["idea", "think"],
    think: ["hmm", "reading", "tablet"],
    tablet: ["laptop", "reading", "think"],
    reading: ["tablet", "laptop", "think"],
    laptop: ["tablet", "reading", "think"],
    cheer: ["grin", "laugh", "determined"],
    content: ["grin", "listen", "sip"],
    sip: ["listen", "content"],
    dreamy: ["content", "listen"],
  },
};

function similarTable(speaker: string): Record<string, string[]> {
  if (speaker === "remy" || speaker === "iyer" || speaker === "nox" || speaker in CUSTOMER_FACES || speaker in TABLE_FACES || speaker in DUO_FACES) return SIMILAR[speaker];
  if (CAST_BY_ID[speaker]?.faces === EXPRESSIONS) return SIMILAR.buddies;
  return SIMILAR.triplets;
}

/** The close alternatives to a face that this person actually has. */
export function similarFaces(speaker: string, face: string): string[] {
  return (similarTable(speaker)[face] ?? []).filter((f) => f !== face && hasFace(speaker, f));
}

/**
 * The nearest face this person has to `face` that isn't in `avoid` — so the
 * same face doesn't come back line after line. Keeps `face` if nothing fits.
 */
export function varyFace(speaker: string, face: string, avoid: readonly string[]): string {
  // Close alternatives first, then their everyday moods, then anything they haven't worn lately.
  const options = [...(similarTable(speaker)[face] ?? []), ...Object.values(CAST_BY_ID[speaker]?.moods ?? {}), ...faceNames(speaker)];
  return options.find((f) => f !== face && !avoid.includes(f) && hasFace(speaker, f)) ?? face;
}

/** Who someone is, in a couple of words, for when another persona mentions them: "Rohan (B2B customer)". */
export const WHO: Record<string, string> = {
  kai: "your chef friend",
  maya: "your analyst friend",
  remy: "your mentor",
  naya: "research team, people & need",
  aarini: "research team, market",
  vera: "research team, tech & ops",
  iyer: "domain expert",
  mira: "customer, uses an existing solution",
  asha: "customer, AI early adopter",
  rohan: "B2B customer",
  arjun: "investor",
  leela: "Investor Team, go-to-market",
  daniel: "Investor Team, finance",
  clara: "Investor Team, legal & regulatory",
  arin: "potential tech cofounder",
  nia: "potential operations cofounder",
  nox: "your custom investigator",
};

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The first time a line mentions someone who isn't in the scene, say who they
 * are in brackets ("that means Rohan (B2B customer) would buy it"). People in
 * the scene, and mentions already followed by a bracket, are left alone.
 */
export function annotateNames(text: string, present: readonly string[] = []): string {
  let out = text;
  for (const c of CAST) {
    const label = WHO[c.id];
    if (!label || present.includes(c.id)) continue;
    const names = c.id === "iyer" ? ["Dr\\.? Iyer", "Iyer"] : [escapeRe(c.name)];
    const re = new RegExp(`(?<![\\w(])(${names.join("|")})((?:'|\u2019)s)?\\b`);
    const m = re.exec(out);
    const end = m ? m.index + m[0].length : -1;
    // Only the first mention, and only if it doesn't already say who they are.
    if (!m || /^\s*\(/.test(out.slice(end))) continue;
    out = `${out.slice(0, end)} (${label})${out.slice(end)}`;
  }
  return out;
}

/** A cast member as a persona presents them (a custom investigator: your name on Nox's face). */
export function castAs(id: string, names?: Record<string, { name: string; occupation?: string; role?: string }>): CastMember | undefined {
  const c = CAST_BY_ID[id];
  const o = names?.[id];
  return c && o ? { ...c, name: o.name || c.name, occupation: o.occupation || c.occupation, role: o.role || c.role } : c;
}
