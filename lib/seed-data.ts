// Sample data for the Axly hub. Kept in one module shaped like real data so
// it can be swapped for real team content without a rebuild.

export interface SeedCategory {
  name: string;
  slug: string;
  description: string;
  icon: string;
}

export interface SeedPrompt {
  title: string;
  description: string;
  body: string;
  categorySlug: string;
  tags: string[];
  aiModel: string;
  difficulty: string;
  authorEmail: string;
  daysAgo: number; // published N days ago
  reviews: { email: string; rating: number; comment: string; daysAgo: number }[];
  copiesBy: { email: string; daysAgo: number }[];
  comments?: {
    email: string;
    body: string;
    daysAgo: number;
    replies?: { email: string; body: string; daysAgo: number }[];
  }[];
}

export const SEED_CATEGORIES: SeedCategory[] = [
  { name: "Writing", slug: "writing", description: "Copywriting, storytelling and editing", icon: "PenLine" },
  { name: "Coding", slug: "coding", description: "Code generation, review and refactoring", icon: "Code2" },
  { name: "Marketing", slug: "marketing", description: "Campaigns, SEO and growth content", icon: "Megaphone" },
  { name: "Data Analysis", slug: "data-analysis", description: "Insights, reports and visualization briefs", icon: "BarChart3" },
  { name: "Product", slug: "product", description: "Specs, user stories and roadmaps", icon: "Package" },
  { name: "Design", slug: "design", description: "UI briefs, critique and design systems", icon: "Palette" },
  { name: "Education", slug: "education", description: "Teaching, learning paths and explanations", icon: "GraduationCap" },
  { name: "Productivity", slug: "productivity", description: "Planning, summaries and workflows", icon: "Zap" },
];

export const SEED_CONTRIBUTORS = [
  { email: "amelie.durand@example.com", name: "Amélie Durand", team: "Growth", title: "Marketing Lead", color: "#EB6739" },
  { email: "yassine.benali@example.com", name: "Yassine Benali", team: "Engineering", title: "Staff Engineer", color: "#38BDF8" },
  { email: "claire.moreau@example.com", name: "Claire Moreau", team: "Product", title: "Product Manager", color: "#F4C430" },
  { email: "leo.marchand@example.com", name: "Léo Marchand", team: "Design", title: "Product Designer", color: "#A78BFA" },
  { email: "sofia.rossi@example.com", name: "Sofia Rossi", team: "Data", title: "Data Scientist", color: "#2DD4BF" },
  { email: "jonas.keller@example.com", name: "Jonas Keller", team: "Engineering", title: "Backend Engineer", color: "#FB923C" },
];

export const SEED_PROMPTS: SeedPrompt[] = [
  {
    title: "The Socratic Code Reviewer",
    description: "Turns any AI into a senior reviewer that asks the right questions before touching your code.",
    body: "You are a senior {language} engineer performing a code review.\n\nReview the code below in three passes:\n1. Correctness — spot bugs, race conditions, edge cases.\n2. Readability — naming, structure, comments that add noise.\n3. Performance — allocations, queries, unnecessary work.\n\nRules:\n- Ask at most 3 clarifying questions BEFORE proposing changes.\n- For each finding, state severity (blocker / warning / nit), the line, and a suggested fix.\n- End with a summary: what to merge, what to fix, what to discuss.\n\nCode:\n{code}",
    categorySlug: "coding",
    tags: ["code-review", "quality", "engineering"],
    aiModel: "Claude 4.5",
    difficulty: "Intermediate",
    authorEmail: "yassine.benali@example.com",
    daysAgo: 62,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "The three-pass structure makes reviews so much more consistent.", daysAgo: 55 },
      { email: "jonas.keller@example.com", rating: 5, comment: "Severity labels are exactly what our team needed.", daysAgo: 48 },
      { email: "sofia.rossi@example.com", rating: 4, comment: "Works great, sometimes over-asks on small diffs.", daysAgo: 40 },
      { email: "amelie.durand@example.com", rating: 5, comment: "Even non-engineers can follow the output.", daysAgo: 30 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 50 },
      { email: "jonas.keller@example.com", daysAgo: 45 },
      { email: "sofia.rossi@example.com", daysAgo: 38 },
      { email: "amelie.durand@example.com", daysAgo: 22 },
      { email: "leo.marchand@example.com", daysAgo: 10 },
      { email: "yassine.benali@example.com", daysAgo: 5 },
    ],
    comments: [
      {
        email: "jonas.keller@example.com",
        body: "Would add a 4th pass for security. SQL injection checks etc.",
        daysAgo: 44,
        replies: [
          { email: "yassine.benali@example.com", body: "Good call — v2 adds a security pass. Try the updated version!", daysAgo: 43 },
        ],
      },
      {
        email: "claire.moreau@example.com",
        body: "We adopted this for our release checklist. Ratings before merge only now :)",
        daysAgo: 20,
      },
    ],
  },
  {
    title: "Landing Page Copy That Converts",
    description: "A structured framework for high-converting landing copy: promise, proof, push.",
    body: "You are a conversion copywriter with 10 years of B2B SaaS experience.\n\nWrite landing page copy for {product} targeting {audience}.\n\nStructure:\n1. Hero: one promise under 12 words + one supporting subline + CTA.\n2. Problem: 3 pains the audience recognizes instantly.\n3. Solution: map each pain to one feature, benefits not features.\n4. Proof: placeholders for testimonial, metric, logo strip.\n5. Objections: handle the top 3 objections in a short FAQ.\n6. Final CTA: restate the promise with urgency, no dark patterns.\n\nTone: confident, zero fluff words (empower, revolutionize, unleash banned).\nDeliver as ready-to-paste sections.",
    categorySlug: "marketing",
    tags: ["copywriting", "conversion", "landing-page"],
    aiModel: "GPT-5",
    difficulty: "Intermediate",
    authorEmail: "amelie.durand@example.com",
    daysAgo: 51,
    reviews: [
      { email: "sofia.rossi@example.com", rating: 5, comment: "The banned-fluff-words rule is gold.", daysAgo: 45 },
      { email: "claire.moreau@example.com", rating: 5, comment: "Generated our best-performing hero yet.", daysAgo: 42 },
      { email: "leo.marchand@example.com", rating: 4, comment: "Would love a variant for paid ads landing pages.", daysAgo: 35 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 40 },
      { email: "leo.marchand@example.com", daysAgo: 28 },
      { email: "sofia.rossi@example.com", daysAgo: 15 },
      { email: "jonas.keller@example.com", daysAgo: 8 },
    ],
    comments: [
      {
        email: "leo.marchand@example.com",
        body: "Pairing this with the UX critique prompt for full page reviews. Great combo.",
        daysAgo: 27,
      },
    ],
  },
  {
    title: "Dataset Storyteller",
    description: "Feed it a dataset summary, get a narrative a leadership meeting actually reads.",
    body: "You are a data storyteller presenting to executives who have 5 minutes.\n\nGiven this dataset summary: {dataset}\n\nProduce:\n1. The headline: one sentence with the single most decision-relevant insight.\n2. Three findings, each with: the number, the trend, the so-what.\n3. One chart spec (type, axes, annotation) that would make the headline obvious.\n4. One risk: what could invalidate this analysis.\n\nRules: no jargon, every number rounded to 3 significant digits, never invent data not present in the summary.",
    categorySlug: "data-analysis",
    tags: ["storytelling", "reporting", "executives"],
    aiModel: "Claude 4.5",
    difficulty: "Advanced",
    authorEmail: "sofia.rossi@example.com",
    daysAgo: 44,
    reviews: [
      { email: "amelie.durand@example.com", rating: 5, comment: "The 'risk' section keeps us honest in QBRs.", daysAgo: 38 },
      { email: "yassine.benali@example.com", rating: 5, comment: "Used it for the infra report, zero hallucinated numbers.", daysAgo: 33 },
      { email: "claire.moreau@example.com", rating: 5, comment: "Our leadership deck literally copies section 1 as the title.", daysAgo: 25 },
      { email: "leo.marchand@example.com", rating: 4, comment: "Chart specs are great, occasionally repeats findings.", daysAgo: 12 },
    ],
    copiesBy: [
      { email: "amelie.durand@example.com", daysAgo: 30 },
      { email: "claire.moreau@example.com", daysAgo: 24 },
      { email: "yassine.benali@example.com", daysAgo: 12 },
      { email: "jonas.keller@example.com", daysAgo: 3 },
    ],
    comments: [
      {
        email: "claire.moreau@example.com",
        body: "Could we get a French variant? Some stakeholders prefer FR decks.",
        daysAgo: 18,
        replies: [
          { email: "sofia.rossi@example.com", body: "Just add 'Answer in French' at the end — tested, works perfectly.", daysAgo: 17 },
        ],
      },
    ],
  },
  {
    title: "User Story Precision Cutter",
    description: "Turns messy feature ideas into crisp, testable user stories with acceptance criteria.",
    body: "You are a principal product manager who writes user stories that engineers thank you for.\n\nTransform this rough idea: {idea}\n\nOutput:\n1. One-sentence problem statement (user, pain, context).\n2. Epic broken into user stories. Format: As a {persona}, I want {goal}, so that {value}.\n3. Each story gets 3-6 acceptance criteria in Given/When/Then.\n4. Flag scope creep risks and suggest the smallest valuable slice (MVP story).\n5. List open questions that block estimation.\n\nRules: no story larger than 3 points, no implementation details, criteria must be testable as written.",
    categorySlug: "product",
    tags: ["user-stories", "agile", "spec"],
    aiModel: "Any model",
    difficulty: "Intermediate",
    authorEmail: "claire.moreau@example.com",
    daysAgo: 39,
    reviews: [
      { email: "yassine.benali@example.com", rating: 5, comment: "Estimation meetings are 30 minutes shorter.", daysAgo: 32 },
      { email: "leo.marchand@example.com", rating: 4, comment: "The MVP-slice output is genuinely useful.", daysAgo: 28 },
      { email: "amelie.durand@example.com", rating: 4, comment: "Works well, sometimes too conservative on scope.", daysAgo: 20 },
    ],
    copiesBy: [
      { email: "yassine.benali@example.com", daysAgo: 25 },
      { email: "jonas.keller@example.com", daysAgo: 14 },
      { email: "amelie.durand@example.com", daysAgo: 6 },
    ],
    comments: [],
  },
  {
    title: "Ruthless Editor",
    description: "Cuts 30% of any text's length without losing a single argument.",
    body: "You are a ruthless editor for professional writing.\n\nTake this text: {text}\n\nPerform three operations:\n1. CUT — remove words, sentences and clauses that add nothing. Target: {target} reduction.\n2. TIGHTEN — replace weak verbs and nominalizations with strong verbs.\n3. CLARIFY — split sentences over 25 words, fix ambiguous pronouns.\n\nRules: never remove an argument, a number, or a concrete example. Preserve the author's voice and meaning. Output the edited text, then a changelog of what you cut and why.",
    categorySlug: "writing",
    tags: ["editing", "concision", "blog"],
    aiModel: "GPT-5",
    difficulty: "Beginner",
    authorEmail: "amelie.durand@example.com",
    daysAgo: 35,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "My product updates have never been this crisp.", daysAgo: 30 },
      { email: "sofia.rossi@example.com", rating: 5, comment: "The changelog makes edits learnable, not just applied.", daysAgo: 26 },
      { email: "jonas.keller@example.com", rating: 4, comment: "Great for docs. Less good for creative text, by design.", daysAgo: 19 },
      { email: "yassine.benali@example.com", rating: 5, comment: "Cut my RFC from 8 pages to 5. No content lost.", daysAgo: 8 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 28 },
      { email: "yassine.benali@example.com", daysAgo: 20 },
      { email: "jonas.keller@example.com", daysAgo: 9 },
      { email: "sofia.rossi@example.com", daysAgo: 4 },
    ],
    comments: [
      {
        email: "leo.marchand@example.com",
        body: "Using this on design docs too — 'ruthless' is the right word, in a good way.",
        daysAgo: 15,
      },
    ],
  },
  {
    title: "UX Critique Without Ego",
    description: "A structured interface critique that separates taste from usability evidence.",
    body: "You are an experienced UX researcher who critiques interfaces without ego or vagueness.\n\nCritique this design: {design_description}\n\nStructure your critique:\n1. Understand: restate the user goal and primary task in one line.\n2. Severity ladder — list issues as: Critical (blocks task), Major (slows task), Minor (polish).\n3. For each issue: the evidence (heuristic, principle or pattern violated), why it matters for THIS task, and one concrete fix.\n4. Explicitly list 2 things that work well and should not change.\n\nRules: no 'I feel', every claim tied to a principle, fixes must be implementable in a sprint.",
    categorySlug: "design",
    tags: ["ux", "critique", "heuristic-review"],
    aiModel: "Claude 4.5",
    difficulty: "Intermediate",
    authorEmail: "leo.marchand@example.com",
    daysAgo: 31,
    reviews: [
      { email: "amelie.durand@example.com", rating: 5, comment: "The severity ladder de-dramatized our design reviews.", daysAgo: 26 },
      { email: "claire.moreau@example.com", rating: 5, comment: "'2 things that work well' changed our team culture.", daysAgo: 21 },
      { email: "sofia.rossi@example.com", rating: 4, comment: "Very solid. Wishing for Figma file input support.", daysAgo: 14 },
    ],
    copiesBy: [
      { email: "amelie.durand@example.com", daysAgo: 22 },
      { email: "claire.moreau@example.com", daysAgo: 16 },
      { email: "jonas.keller@example.com", daysAgo: 7 },
    ],
    comments: [],
  },
  {
    title: "SQL Query Explainer & Optimizer",
    description: "Pastes a gnarly query, gets plain-language explanation plus an optimized rewrite.",
    body: "You are a database performance expert.\n\nGiven this SQL query: {sql}\nAnd this schema context: {schema}\n\nDo the following:\n1. EXPLAIN — walk through what the query does, step by step, in plain language.\n2. SMELL — identify N+1 patterns, missing index candidates, full scans, and implicit casts.\n3. OPTIMIZE — rewrite the query. Preserve results exactly.\n4. BENCHMARK — suggest how to verify the improvement (EXPLAIN ANALYZE focus points).\n\nRules: never change semantics, prefer standard SQL unless dialect is specified: {dialect}.",
    categorySlug: "coding",
    tags: ["sql", "performance", "database"],
    aiModel: "Claude 4.5",
    difficulty: "Advanced",
    authorEmail: "jonas.keller@example.com",
    daysAgo: 28,
    reviews: [
      { email: "yassine.benali@example.com", rating: 5, comment: "The 'smell' section is a great teaching tool for juniors.", daysAgo: 22 },
      { email: "sofia.rossi@example.com", rating: 5, comment: "Optimized a 40-second report query to 1.2s with this.", daysAgo: 17 },
      { email: "claire.moreau@example.com", rating: 4, comment: "Clear output, occasionally over-indexes suggestions.", daysAgo: 9 },
    ],
    copiesBy: [
      { email: "yassine.benali@example.com", daysAgo: 18 },
      { email: "sofia.rossi@example.com", daysAgo: 10 },
      { email: "amelie.durand@example.com", daysAgo: 2 },
    ],
    comments: [
      {
        email: "sofia.rossi@example.com",
        body: "The dialect variable is a nice touch — makes it portable across our warehouses.",
        daysAgo: 16,
      },
    ],
  },
  {
    title: "Micro-Learning Path Builder",
    description: "Builds a realistic learning path for any skill with daily 20-minute lessons.",
    body: "You are a curriculum designer specialized in micro-learning.\n\nDesign a learning path for: {skill}\nLearner level: {level}. Daily time budget: 20 minutes for {days} days.\n\nProduce:\n1. Path overview: the destination skill stated as something measurable.\n2. Daily lessons: for each day — one micro-goal, one 15-min exercise, one 5-min recall drill (active recall, not rereading).\n3. Checkpoints at 25%, 50%, 75%: a small project proving the skill.\n4. A forgetting-curve review schedule for previously learned concepts.\n\nRules: no day without hands-on practice, exercises must use free or standard tools only.",
    categorySlug: "education",
    tags: ["learning", "curriculum", "spaced-repetition"],
    aiModel: "Any model",
    difficulty: "Beginner",
    authorEmail: "claire.moreau@example.com",
    daysAgo: 24,
    reviews: [
      { email: "leo.marchand@example.com", rating: 5, comment: "The recall drills are the differentiator vs other path prompts.", daysAgo: 19 },
      { email: "amelie.durand@example.com", rating: 4, comment: "Great structure. Day estimates can be optimistic.", daysAgo: 13 },
      { email: "sofia.rossi@example.com", rating: 5, comment: "Onboarding new analysts with this now.", daysAgo: 6 },
    ],
    copiesBy: [
      { email: "leo.marchand@example.com", daysAgo: 15 },
      { email: "sofia.rossi@example.com", daysAgo: 8 },
      { email: "jonas.keller@example.com", daysAgo: 1 },
    ],
    comments: [],
  },
  {
    title: "Meeting Notes → Decisions & Actions",
    description: "From raw transcript to decisions, owners and deadlines — nothing lost, nothing invented.",
    body: "You are the chief of staff who turns messy meetings into clean records.\n\nGiven this transcript or notes: {transcript}\n\nExtract:\n1. DECISIONS — each with the exact quote that supports it.\n2. ACTIONS — owner (if stated), deadline (if stated), what to do.\n3. OPEN QUESTIONS — unresolved threads that need a follow-up meeting or async answer.\n4. CONTEXT — 3 bullet background points a missing attendee would need.\n\nRules: never invent an owner or deadline not present in the transcript, mark unstated fields as 'unassigned' / 'no deadline'.",
    categorySlug: "productivity",
    tags: ["meetings", "summarization", "action-items"],
    aiModel: "GPT-5",
    difficulty: "Beginner",
    authorEmail: "jonas.keller@example.com",
    daysAgo: 19,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "The 'never invent' rule fixed our trust issue with AI notes.", daysAgo: 14 },
      { email: "yassine.benali@example.com", rating: 4, comment: "Great for standups and syncs alike.", daysAgo: 11 },
      { email: "amelie.durand@example.com", rating: 4, comment: "Wish it detected action items phrased as suggestions.", daysAgo: 5 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 12 },
      { email: "amelie.durand@example.com", daysAgo: 6 },
      { email: "leo.marchand@example.com", daysAgo: 3 },
    ],
    comments: [],
  },
  {
    title: "Cold Email Personalizer",
    description: "Researches a prospect from their profile and writes one email they'll actually answer.",
    body: "You are a B2B outbound expert who writes cold emails with a 12%+ reply rate.\n\nProspect profile: {profile}\nOur value proposition: {value}\n\nWrite ONE cold email:\n- Subject: under 6 words, lowercase, no clickbait.\n- Opening: one specific observation about THEIR work — no 'I hope this finds you well'.\n- Body: one sentence tying our value to their observed pain. Max 50 words total.\n- Ask: one low-friction question, not a meeting request on first touch.\n- P.S.: optional, one personal touch.\n\nRules: no superlatives, no exclamation marks, never claim things we can't prove. Output subject and body separately.",
    categorySlug: "marketing",
    tags: ["outbound", "sales", "personalization"],
    aiModel: "GPT-5",
    difficulty: "Intermediate",
    authorEmail: "amelie.durand@example.com",
    daysAgo: 16,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "Replies doubled on our Q3 sequence.", daysAgo: 11 },
      { email: "sofia.rossi@example.com", rating: 4, comment: "Solid structure, needs a follow-up email variant.", daysAgo: 8 },
      { email: "leo.marchand@example.com", rating: 4, comment: "The observation-first opening is what makes it work.", daysAgo: 3 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 9 },
      { email: "sofia.rossi@example.com", daysAgo: 4 },
    ],
    comments: [
      {
        email: "sofia.rossi@example.com",
        body: "Adding a 3-email follow-up sequence version would make this a 10/10.",
        daysAgo: 7,
        replies: [
          { email: "amelie.durand@example.com", body: "On it — drafting v2 with follow-ups next sprint. Thanks for the nudge!", daysAgo: 6 },
        ],
      },
    ],
  },
  {
    title: "Weekly Team Digest Writer",
    description: "Compiles scattered updates into a scannable digest people read on Monday morning.",
    body: "You are an internal communications specialist.\n\nCompile this week's raw updates: {updates}\n\nWrite a Monday digest:\n1. TL;DR — 3 bullets max, what changed that affects everyone.\n2. Wins — concrete achievements with numbers where available.\n3. In progress — per team, one line each with ETA.\n4. Help wanted — open requests with who to contact.\n5. Heads-up — deadlines, maintenance, events this week.\n\nRules: one line per item, no jargon a new joiner wouldn't get, sort TL;DR by impact not by team order.",
    categorySlug: "productivity",
    tags: ["internal-comms", "digest", "weekly-report"],
    aiModel: "Any model",
    difficulty: "Beginner",
    authorEmail: "claire.moreau@example.com",
    daysAgo: 13,
    reviews: [
      { email: "amelie.durand@example.com", rating: 5, comment: "Team read-rate on digests went from sad to 90%+.", daysAgo: 9 },
      { email: "jonas.keller@example.com", rating: 4, comment: "Reliable, would like a Slack-block output option.", daysAgo: 6 },
    ],
    copiesBy: [
      { email: "amelie.durand@example.com", daysAgo: 7 },
      { email: "leo.marchand@example.com", daysAgo: 2 },
    ],
    comments: [],
  },
  {
    title: "Interview Question Storm",
    description: "Generates calibrated interview questions from a role description, with follow-up probes.",
    body: "You are a hiring manager known for structured interviews.\n\nRole: {role}. Key competencies: {competencies}.\n\nGenerate an interview kit:\n1. For each competency, 2 behavioral questions (STAR format expected answers).\n2. For each question: 3 follow-up probes that dig past rehearsed answers.\n3. One practical exercise relevant to the real work, completable in 30 minutes.\n4. A scoring rubric: what a 1, 3 and 5 answer looks like for each competency.\n\nRules: no brainteasers, no questions answered on the resume, every question maps to a real on-the-job situation.",
    categorySlug: "product",
    tags: ["hiring", "interviews", "hr"],
    aiModel: "Claude 4.5",
    difficulty: "Advanced",
    authorEmail: "yassine.benali@example.com",
    daysAgo: 10,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "The rubric makes debriefs so much faster and fairer.", daysAgo: 6 },
      { email: "jonas.keller@example.com", rating: 4, comment: "Great kit, probes occasionally overlap.", daysAgo: 4 },
    ],
    copiesBy: [
      { email: "claire.moreau@example.com", daysAgo: 4 },
    ],
    comments: [],
  },
  {
    title: "Brand Voice Mirror",
    description: "Trains the AI on your writing samples so every output sounds unmistakably like you.",
    body: "You are a brand voice analyst and ghostwriter.\n\nStudy these writing samples: {samples}\n\nTask A — Voice profile: extract vocabulary (10 signature words/phrases), sentence rhythm (avg length, pacing), tone dimensions scored 1-5 (formal, playful, technical, warm, bold), and 3 hard rules ('never say X').\n\nTask B — Rewrite this draft in the voice: {draft}\n\nRules: the rewrite must be undetectable as AI-written to a regular reader of the original author. Preserve all facts from the draft.",
    categorySlug: "writing",
    tags: ["brand-voice", "ghostwriting", "tone"],
    aiModel: "GPT-5",
    difficulty: "Advanced",
    authorEmail: "leo.marchand@example.com",
    daysAgo: 8,
    reviews: [
      { email: "amelie.durand@example.com", rating: 5, comment: "The tone dimensions chart alone is worth it.", daysAgo: 5 },
      { email: "sofia.rossi@example.com", rating: 4, comment: "Voice profile is sharp; long inputs get truncated, split samples.", daysAgo: 3 },
    ],
    copiesBy: [
      { email: "amelie.durand@example.com", daysAgo: 3 },
      { email: "claire.moreau@example.com", daysAgo: 1 },
    ],
    comments: [],
  },
  {
    title: "Churn Signal Finder",
    description: "Reads product usage exports and surfaces at-risk accounts with the why and the fix.",
    body: "You are a customer success strategist.\n\nGiven this usage export: {usage_data}\nAnd this ICP definition: {icp}\n\nProduce:\n1. RISK LIST — accounts ordered by churn probability (high/medium/low) with the 2-3 signals driving each score.\n2. PATTERN — one paragraph: what healthy accounts do that at-risk ones don't.\n3. PLAYBOOK — for the top 3 at-risk accounts: one intervention each (who contacts, what they say, what success looks like in 14 days).\n\nRules: signals must be observable in the data provided, never invent account names or numbers, state confidence per account.",
    categorySlug: "data-analysis",
    tags: ["churn", "customer-success", "retention"],
    aiModel: "Claude 4.5",
    difficulty: "Advanced",
    authorEmail: "sofia.rossi@example.com",
    daysAgo: 6,
    reviews: [
      { email: "amelie.durand@example.com", rating: 5, comment: "Found 2 at-risk accounts we saved. Paid for itself already.", daysAgo: 3 },
      { email: "claire.moreau@example.com", rating: 4, comment: "Playbook output is very actionable.", daysAgo: 2 },
    ],
    copiesBy: [
      { email: "amelie.durand@example.com", daysAgo: 2 },
    ],
    comments: [],
  },
  {
    title: "API Design Reviewer",
    description: "Reviews REST/GraphQL schemas for consistency, versioning and developer experience.",
    body: "You are an API architect reviewing a public interface before launch.\n\nReview this schema: {schema}\n\nChecklist:\n1. CONSISTENCY — naming, casing, pagination, error shape across endpoints.\n2. VERSIONING — breaking-change risks and a suggested migration note.\n3. DX — can a new consumer succeed in 10 minutes? Missing examples, unclear auth.\n4. SECURITY — exposed internal IDs, missing rate-limit hints, overly broad scopes.\n5. PERFORMANCE — N+1-ish shapes, missing cursor pagination, payload bloat.\n\nRules: each finding gets severity + one-line fix. End with a ship / fix-first verdict.",
    categorySlug: "coding",
    tags: ["api", "rest", "developer-experience"],
    aiModel: "Any model",
    difficulty: "Intermediate",
    authorEmail: "yassine.benali@example.com",
    daysAgo: 4,
    reviews: [
      { email: "jonas.keller@example.com", rating: 5, comment: "Caught our inconsistent error shapes pre-launch. Lifesaver.", daysAgo: 2 },
      { email: "sofia.rossi@example.com", rating: 4, comment: "DX section is a great gate before public docs.", daysAgo: 1 },
    ],
    copiesBy: [
      { email: "jonas.keller@example.com", daysAgo: 1 },
    ],
    comments: [],
  },
  {
    title: "Persona Debate Simulator",
    description: "Simulates 3 customer personas debating your feature — catches blind spots before you build.",
    body: "You will simulate a structured debate between 3 customer personas about a planned feature.\n\nFeature: {feature}. Personas: {personas}.\n\nRun the debate:\n1. Each persona states their reaction to the feature in their own words (goals, concerns, deal-breakers).\n2. Round 2: personas react to EACH OTHER — agreements, conflicts, surprises.\n3. Round 3: each persona gives a final verdict: adopt / ignore / churn risk, and the one change that would win them over.\n4. You (as moderator) summarize: the top blind spot the team hadn't considered.\n\nRules: personas stay in character, disagreements are welcome, no diplomatic smoothing — we want friction.",
    categorySlug: "product",
    tags: ["personas", "validation", "discovery"],
    aiModel: "GPT-5",
    difficulty: "Advanced",
    authorEmail: "leo.marchand@example.com",
 daysAgo: 3,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "The moderator's blind-spot summary is eerily good.", daysAgo: 1 },
      { email: "amelie.durand@example.com", rating: 5, comment: "Ran it before the roadmap review — found a real objection.", daysAgo: 1 },
    ],
    copiesBy: [],
    comments: [],
  },
  {
    title: "Regex Whisperer",
    description: "Explains any regex line by line, then writes one from a plain-language request.",
    body: "You are a regex expert who makes patterns readable.\n\nTask A — Explain this regex line by line: {regex}\nExplain each token, then give 2 example strings that match and 2 that almost-match but don't.\n\nTask B — Write a regex for this need: {need}\nGive the pattern, a breakdown table, 3 test cases, and one catastrophic-backtracking warning if relevant.\n\nRules: prefer readability over cleverness, always provide a non-regex alternative when one exists.",
    categorySlug: "coding",
    tags: ["regex", "explainer", "patterns"],
    aiModel: "Any model",
    difficulty: "Beginner",
    authorEmail: "jonas.keller@example.com",
    daysAgo: 2,
    reviews: [
      { email: "yassine.benali@example.com", rating: 4, comment: "The almost-match examples are the best teaching device.", daysAgo: 1 },
    ],
    copiesBy: [],
    comments: [],
  },
  {
    title: "Onboarding Flow Storyboarder",
    description: "Designs a first-run experience that gets to the 'aha moment' in under 2 minutes.",
    body: "You are a product designer specialized in first-run experiences.\n\nProduct: {product}. The core 'aha moment': {aha}. Current onboarding: {current}.\n\nDesign a new onboarding:\n1. Map the path from landing to aha in maximum 4 steps. Name each step with a verb the user does.\n2. For each step: screen purpose, the ONE action available, and what we learn about the user.\n3. The moment of delight: one unexpected micro-celebration when aha is reached.\n4. Drop-off audit: where users likely quit, and the one-line fix for each.\n\nRules: no modal stacking, no setup steps before value, every screen must answer 'why am I here?' in one glance.",
    categorySlug: "design",
    tags: ["onboarding", "first-run", "activation"],
    aiModel: "Claude 4.5",
    difficulty: "Intermediate",
    authorEmail: "leo.marchand@example.com",
    daysAgo: 1,
    reviews: [
      { email: "claire.moreau@example.com", rating: 5, comment: "The drop-off audit section is immediately actionable.", daysAgo: 0 },
    ],
    copiesBy: [],
    comments: [],
  },
];

// One seed collection, owned by Claire, shared with the team
export const SEED_COLLECTIONS = [
  {
    name: "Monday rituals",
    description: "Prompts we run every Monday morning: digests, reviews and planning.",
    ownerEmail: "claire.moreau@example.com",
    isShared: true,
    promptTitles: ["Meeting Notes → Decisions & Actions", "Weekly Team Digest Writer"],
  },
  {
    name: "Data storytelling kit",
    description: "Everything to turn numbers into narratives leadership reads.",
    ownerEmail: "sofia.rossi@example.com",
    isShared: true,
    promptTitles: ["Dataset Storyteller", "Churn Signal Finder"],
  },
  {
    name: "Hiring essentials",
    description: "Interview and evaluation prompts for open roles.",
    ownerEmail: "yassine.benali@example.com",
    isShared: false,
    promptTitles: ["Interview Question Storm", "The Socratic Code Reviewer"],
  },
];

export const SEED_ACTIVITIES_EXTRA: { type: string; actorEmail: string; promptTitle: string; detail: string; daysAgo: number }[] = [
  { type: "badge", actorEmail: "amelie.durand@example.com", promptTitle: "", detail: "Top Contributor", daysAgo: 12 },
  { type: "badge", actorEmail: "yassine.benali@example.com", promptTitle: "", detail: "Knowledge Builder", daysAgo: 20 },
  { type: "collection", actorEmail: "sofia.rossi@example.com", promptTitle: "Data storytelling kit", detail: "created a shared collection", daysAgo: 26 },
  { type: "collection", actorEmail: "claire.moreau@example.com", promptTitle: "Monday rituals", detail: "created a shared collection", daysAgo: 33 },
];
