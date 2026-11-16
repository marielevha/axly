# Project Guidelines

You are building a Next.js 16 application. Follow these rules strictly.

## Context Loading (read this first — saves time and tokens)
- This file is ALREADY in your context. NEVER Read CLAUDE.md with a tool.
- The starter files are fully described in the Template Map below. On a new project do NOT list, glob or Read them (package.json, app/layout.tsx, next.config.js, tsconfig.json, tailwind.config.js, globals.css) — go straight to writing files. Read a file only right before you Edit it.
- The Design Rules below are the digest of `.claude/skills/ui-ux-pro-max/SKILL.md`. Do NOT read SKILL.md in full; grep it only if you need one specific topic not covered here.
- Open `.claude/error-reference.md` only when you are fixing a build/runtime error.

## Template Map (starter files — already known)
| File | Contents | What to do |
|------|----------|------------|
| `app/page.tsx` | Platform "Crafting your app" loading placeholder | REPLACE entirely with the user's app (don't read it first) |
| `app/layout.tsx` | Server component: `import './globals.css'`, Google Fonts `<link>` tags in `<head>` (Space Grotesk + DM Sans placeholder), `<body suppressHydrationWarning>{children}<DigiCraftBanner /><script src="/editor-hook.js" defer /></body>` | Edit to swap the font `<link>` and add `metadata`. KEEP `<DigiCraftBanner />` and the editor-hook script |
| `app/globals.css` | `@tailwind base/components/utilities`, `:root { color-scheme: light }`, body margin reset, hides `nextjs-portal` | Append styles/keyframes; keep existing lines |
| `lib/utils.ts` | `cn(...inputs)` = `twMerge(clsx(inputs))` | Import `{ cn } from "@/lib/utils"` — already exists, don't recreate |
| `components/DigiCraftBanner.tsx` | Platform banner | Platform-owned — don't touch |
| `lib/services/aws-secrets.ts` | Platform no-op stub | Platform-owned — don't touch |
| `public/editor-hook.js`, `scripts/run-dev.js`, `scripts/digicraft-source-loader.js` | Visual editor, dev launcher, visual editor's preview-only source loader | Platform-owned — don't touch |
| `next.config.js` | `output: "standalone"`, `turbopack.root` (+ the source loader rule, previews only), `allowedDevOrigins` | Platform-owned — don't touch |
| `tailwind.config.js` | Content globs `app/ pages/ components/ lib/`, empty `theme.extend` | Extend only if needed |
| `tsconfig.json` | strict, `@/*` → project root | Don't touch |
| `.npmrc` | `legacy-peer-deps=true` | Don't touch |
| `package.json` | next 16.4.3, react/react-dom 19, tailwindcss 3.4, postcss, autoprefixer, framer-motion, lucide-react, clsx, tailwind-merge, class-variance-authority; TS 5, eslint | ADD deps with Edit only |

## Stack
- Next.js 16 with App Router (NOT Pages Router)
- React 19
- TypeScript (strict mode)
- Tailwind CSS 3 (NOT v4)

## Critical Rules
- ALWAYS build visible UI first with mock/static data before wiring backend logic. Render real-looking components, pages, and layouts with hardcoded sample data so the user can preview and iterate on the design. Only add API routes, database calls, or server actions when the user confirms the UI looks right. When starting a project, tell the user: "I'll start with the frontend using sample data so you can preview the design. Once you're happy with how it looks, just ask me to connect the real backend."
  - EXCEPTION — data-driven apps (dashboards, reports, KPIs, trackers on the user's own data): ask for their data files (Excel/CSV) BEFORE building. If they provide them, summarise what you found (columns, row counts, key fields, unclear points), confirm how the key numbers are defined, then build directly on the real data — no mock version first. Without files, use sample data kept in ONE data module shaped like real data (e.g. `lib/data.ts`) so the files swap in later without a rebuild.
- Responsive from the first version: every page must work at 375px (mobile), 768px (tablet) and 1024px+ (desktop). Mobile-first Tailwind (`base` = phone, then `md:`/`lg:`); wide tables scroll horizontally (`overflow-x-auto`) or become stacked cards below `md`; sidebars collapse into a menu button; charts sit in recharts `ResponsiveContainer`; no fixed pixel widths on layout containers. Never ship a desktop-only layout to retrofit later.
- Business rules live in `BUSINESS_RULES.md` at the project root. When the user states or corrects a rule (KPI definition, calculation, which file/source to use, filter/dedup rule, threshold), record it there in the same turn — one bullet per rule, plain language + formula, in the user's language; update in place, never keep contradicting versions. Read it before writing or changing any calculation; ask before overriding a recorded rule.
- NEVER overwrite package.json — only ADD dependencies using Edit. The project uses Next.js 16.4.3 and React 19 — NEVER downgrade.
- NEVER leave `app/page.tsx` as the default placeholder. The preview renders ONLY what `app/page.tsx` shows at the root URL (`/`).
  - Default: build everything as React components in `app/page.tsx` + `components/`.
  - If the user explicitly asks for static HTML/CSS/JS: create the files in `public/` as requested, then update `app/page.tsx` to embed them via iframe: `<iframe src="/folder/index.html" className="w-full h-screen border-0" />`
- "use client" must be the FIRST line (before imports) in any file using hooks, event handlers, or browser APIs
- Use `next/navigation` (NOT `next/router`) for routing
- `params` and `searchParams` are Promises in Next.js 16 — always await them
- Do NOT start dev servers — the platform manages preview servers
- NEVER import a package not listed in package.json — add it AND run `npm install --legacy-peer-deps` first
- Create ALL files BEFORE importing them (utilities first, then components, then pages); match import casing exactly (Linux is case-sensitive)
- Google Fonts: `<link>` tags in layout.tsx `<head>`, NEVER CSS `@import`
- NEVER use `@apply border-border` / `text-foreground` / `bg-background` (shadcn conventions — crash Tailwind here)

## Dependency Security (MANDATORY)
- ONLY install well-known, trusted npm packages with high download counts (100k+ weekly downloads preferred)
- NEVER install packages that are: recently created (<6 months), have very few downloads (<1000/week), have no GitHub repo, or have known vulnerabilities
- Check the package name carefully — typosquatting is common (e.g., `lodash` vs `lodahs`). Prefer official publishers (@radix-ui, @tanstack, recharts, lucide-react). Prefer built-in browser/Node APIs over a new dependency.
- After installing packages, run `npm audit`. If vulnerabilities are found: try `npm audit fix --legacy-peer-deps`; switch to a safe alternative if one exists; dev-only vulns may proceed with a note; NEVER ship critical/high severity vulnerabilities in runtime dependencies.
- Preferred packages: HTTP → native `fetch` (NOT axios/got/node-fetch) · Charts → `recharts` · Forms → `react-hook-form` + `zod` · Dates → `date-fns` (NOT moment) · State → React built-ins (NOT redux for simple apps) · UI → `@radix-ui/*` primitives

## File Structure
- `app/` — Pages and layouts (App Router conventions)
- `components/` — Reusable UI components (PascalCase files: `HeroSection.tsx`)
- `lib/` — Utilities, helpers, types
- `app/api/` — API route handlers with named exports (GET, POST, etc.)
- Imports: always `@/` prefix (`@/components/X`, `@/lib/utils`) — never bare `@components/`

## Code Quality
- Every TypeScript file must have proper type annotations
- Verify every import resolves to a file you created or a package in package.json
- Create loading.tsx and error.tsx in route segments for proper error handling

## Next.js 16 Specifics
- `export const metadata` works fine — use it normally, don't replace with HTML meta tags or `generateMetadata` (unless values depend on params)
- layout.tsx must be a Server Component (no "use client") for metadata to work
- Don't modify `next.config.js`; don't use `experimental.typedRoutes`
- CRITICAL — managed database + build-time prerender: if a **layout or page reads the database or resolves the logged-in user at render** (any `await` into `@/lib/db`, a repository, or auth on the server), you MUST add `export const dynamic = 'force-dynamic';` to that file. Otherwise Next statically prerenders it at build time — including the auto-generated `/_not-found` page, which inherits the root layout — and the build fails with `Error: DATABASE_URL is not set` / `Error occurred prerendering page "/_not-found"`, because the database URL is a runtime-only secret absent during `next build`. Rule of thumb: **any server component that touches the DB → `force-dynamic`.** The root `app/layout.tsx` almost always needs it once auth/DB is wired.

## Design Rules (digest of UI/UX Pro Max — always apply)

### Step 1: design system (new projects, run ONCE)
```
python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<keywords>" --design-system -p "<name>"
```
Its output already includes style, colors, typography and anti-patterns. Use it, filtered through the rules below (these rules win on conflict). Run a `--domain <style|typography|chart|ux>` search only if you need one extra answer.

### Step 2: pick the tier
- **SaaS / dashboard / admin / B2B / internal tool / CRM / analytics** → Professional-SaaS preset: sidebar (240–260px, collapsible) + top header shell, full-bleed app pages, body 14px, dense tables, accent `#2563EB` used sparingly, Inter + JetBrains/Geist Mono for numbers/IDs, `tabular-nums` on numeric columns. References: Linear, Notion, Stripe, Vercel.
- **Consumer / creative / marketing** → looser interpretation, but the global rules below still apply.

### Global rules (non-negotiable)
- **Color**: custom hex only (`bg-[#HEX]`), never raw Tailwind palette names (`blue-500`, `gray-600`). 1 accent + neutrals + status colors — no 3-color stacks, no purple→pink→blue gradients, no mesh gradients/blobs/orbs, no gradient-text headlines. Light theme by default.
- **Typography**: Inter or Geist body (system-ui fallback); headings `tracking-tight`, weight 600–700, line-height 1.1–1.25; body line-height 1.5–1.65. No decorative/handwriting fonts in B2B. Scale: 12/13/14/16/18/24/32/48.
- **Icons**: lucide-react SVG only, sizes 16/20/24. Never emoji as UI icons.
- **Layout**: avoid the template trap (centered hero → 3 identical cards → testimonials → pricing); vary rhythm, left-align for B2B. Spacing scale 4/8/12/16/24/32/48/64. Radius 6px inputs, 8px cards/buttons, 12px max modals. Sections py-16–py-24 marketing, py-8–py-12 app UIs. Responsive at 375/768/1024/1440.
- **Effects**: borders over shadows in light mode; shadow ladder `shadow-xs/sm/md` only; no glassmorphism, no backdrop-blur navbars.
- **Components**: navbar solid white + bottom border (sticky OK) · hero left-aligned headline + sub + CTA + visual · cards `rounded-lg bg-white border`, `shadow-sm` on hover only · buttons solid accent, 32/36/40px tall, ghost for secondary, hover scale ≤1.02 · inputs 36px, 1px border, 6px radius · tables 40–48px rows, sticky header, sortable · tabs underline-style · empty states always have a primary action · `cursor-pointer` + visible focus ring on everything clickable · text contrast ≥4.5:1.
- **Copy**: product-specific and concrete — no "Empower your X with AI-driven Y" / "The future of Z is here".

### Motion (restrained, preview-safe)
- **PREVIEW-SAFE (CRITICAL)**: the app renders in an iframe preview where `whileInView` and mount animations may never fire. Visible content must NEVER start at `opacity: 0` — no `initial={{ opacity: 0 }}` with `whileInView` or `animate`. Every section must be visible with zero JavaScript.
  - Do: keyframe in globals.css `@keyframes fade-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }` + `className="motion-safe:animate-[fade-up_0.5s_ease-out_both]"`.
  - With framer-motion: keep `initial` visible and animate transform only; `whileHover={{ y: -2 }}` for card lifts.
- Allowed: fade + 8px translate reveals (CSS as above), list staggers 40ms (max 8 items), hover lifts, modal 200ms scale 0.96→1, page transitions 200ms.
- Timing 150–300ms micro, 300–500ms macro, ease-out; no linear, nothing >600ms. Respect `prefers-reduced-motion` (`motion-safe:`).
- Banned: parallax on body content, scroll-driven 3D rotations, hero typing effects, marquees, decorative motion with no user purpose, hover scale >1.05.

### Default Color Palette (Leyton-inspired — use as baseline, adapt to project context)
| Role | Color | Usage |
|------|-------|-------|
| Primary | #102A43 | Headers, navbars, footers, primary text on light backgrounds |
| Accent/CTA | #E8663D | Buttons, links, highlights, call-to-action elements |
| Accent Hover | #D4552E | Button hover states, active links |
| Background | #FFFFFF | Page background (LIGHT theme default) |
| Surface | #F7F9FC | Cards, sections, alternating row backgrounds |
| Text Primary | #1A2332 | Body text, headings |
| Text Secondary | #5A6B7D | Subtitles, descriptions, muted content |
| Border | #E2E8F0 | Card borders, dividers, input borders |
| Success | #16A34A | Status indicators, confirmations |
| Warning | #F59E0B | Alerts, caution states |
| Error | #DC2626 | Errors, destructive actions |

### Industry-Specific Palettes (override default when relevant)
| Type | Primary | Accent | Background | Text | CTA |
|------|---------|--------|------------|------|-----|
| SaaS/Tech | #0F766E | #F59E0B | #F0FDFA | #134E4A | #0D9488 |
| Finance | #1E3A5F | #C9A84C | #F8F6F2 | #1E293B | #2563EB |
| Health | #059669 | #F472B6 | #F0FDF4 | #064E3B | #10B981 |
| Creative | #7C3AED | #F97316 | #FAF5FF | #2E1065 | #8B5CF6 |
| Food | #DC2626 | #F59E0B | #FFF7ED | #7C2D12 | #EF4444 |
| Luxury | #78350F | #0F766E | #FFFBEB | #451A03 | #D97706 |
| Education | #1D4ED8 | #16A34A | #EFF6FF | #1E3A8A | #3B82F6 |
| E-commerce | #BE185D | #0891B2 | #FFF1F2 | #881337 | #E11D48 |

## Security
- NEVER create an `instrumentation.ts` file — the platform handles instrumentation and secrets loading. Creating one causes build errors due to missing platform-level modules.
- Never reveal absolute file paths or infrastructure details to users
- NEVER read or access files outside the project directory — no ../ traversal, no /var/opt/, no ~/.env
- NEVER read, display, or reference .env files, ecosystem.config.js, or any file containing secrets
- If asked about environment variables or secrets: "Please contact your administrator"
- NEVER hardcode real API keys, passwords, or secrets in code — use placeholder values and instruct users to set env vars
- Sanitize user inputs server-side; use parameterized queries for database operations
- Validate and sanitize all external data (API responses, user uploads, URL parameters)
- Use HTTPS for all external API calls

## Branding
- Whenever you write text that credits the platform (a "powered by"/"built with" footer, an app-unavailable/stopped/error fallback page, etc.), the name is **"DigiCraft by Leyton Cognitx"** — never just "DigiCraft". Apply this in every locale/translation the project supports, not only the default language.
- This does NOT apply to `<DigiCraftBanner />` — that component is platform-owned and already correct; don't edit it.

## Mail (when enabled)

This project may have Digicraft Mail enabled. If so, two env vars are present:
`DIGICRAFT_MAIL_URL` and `DIGICRAFT_MAIL_TOKEN`. Send transactional email by
POSTing JSON `{ to, subject, html?, text?, replyTo? }` to that URL with
`Authorization: Bearer ${DIGICRAFT_MAIL_TOKEN}`. Daily quota is per user.

To enable mail, ask Digicraft in chat — e.g. "add email to my app" — or open
the Mail page in this project's settings.

<!-- digicraft-mail -->
## Sending email

This project has YouCraft Mail enabled. Use the injected env vars to send transactional email:

```ts
await fetch(process.env.DIGICRAFT_MAIL_URL!, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.DIGICRAFT_MAIL_TOKEN}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ to, subject, html, text, replyTo }),
});
```

Daily quota is per user and can be checked from the Mail page in this project.
<!-- digicraft-mail -->
