# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, and others) working in this repo. Read the [README.md](README.md) for the product and architecture.

## Project summary

WearWise is a multi-user, mobile-first **PWA**. Each user signs in (Supabase Auth), photographs clothing items one at a time, and the items are stored in their account permanently. Every day (reset at 06:00 by default) the home page shows outfits per mood (classy, casual, sport, work, night-out), built from the user's *current* wardrobe. The outfit engine runs on the device. AI is optional and goes through a Cloudflare Worker that calls Claude.

## Hard constraints

1. **$0 baseline.** Stay inside the free tiers (Supabase, Cloudflare, GitHub Pages). Every feature must work without AI.
2. **User isolation is non-negotiable.** Every table has `user_id` + an owner-only RLS policy; photos live under `<user id>/` in the private `wardrobe` bucket. Any new table or bucket needs the same. Never use a service-role key in the app. Schema changes go in a **new** file in `supabase/migrations/`.
3. **Secrets.** The Anthropic API key exists only as a Worker secret (`wrangler secret put`). Never put it in the repo, in `VITE_*` env vars, in the app bundle, in logs or in backups. `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_API_URL` are public by design. `.dev.vars` and `.env*` are gitignored. Keep them that way.
4. **One AI call per day** for the daily plan (plus explicit user actions: tagging a photo, "New day"). Never call the AI in a loop or on every render.
5. **Never trust AI output.** Every AI outfit goes through `isValidOutfit` / `mergeOutfits` (`src/engine/validate.ts`). The Worker also drops unknown ids.
6. **Text only for the stylist.** `/daily` receives metadata, never photos.
7. **Excluded categories:** socks and underwear. Don't add them.
8. **Mobile first.** Design for a 375 px viewport, touch targets ≥ 44 px, and respect safe-area insets. iOS Safari is the strictest platform: test against it (e.g. no WebP encoding from canvas, so use JPEG).

## Layout

```
src/
  app/          pages: AuthPage, TodayPage, WardrobePage, AddItemPage, SettingsPage
  components/   ItemForm, OutfitCard, ItemImage, Chips
  data/         supabase (client + session hook), repo (all DB/storage calls), query (tiny cache:
                useQuery + invalidate), imageCache (Dexie photo cache), legacy (import pre-account local data)
  engine/       pure TS, no DOM/IO: color, context, score, generate, validate, util (+ engine.test.ts)
  services/     daily (plan orchestration), ai (Worker client), weather (Open-Meteo), backup
  vision/       image resize/encode, dominant-color extraction
  types/        domain types and enums
supabase/migrations/  SQL schema, RLS policies, storage bucket + policies, ping()
worker/         Cloudflare Worker (AI proxy): src/index.ts, test/auth.test.ts, wrangler.jsonc
.github/workflows/deploy.yml     lint + test + build → GitHub Pages; Worker deploy if CLOUDFLARE_API_TOKEN is set
.github/workflows/keepalive.yml  daily ping so the free Supabase project never pauses
```

## Key flows

- **Daily plan** (`services/daily.ts`): `ensureTodayPlan()` builds a local plan for `dayKey(now, resetHour)` if none exists. Then `upgradeWithAi(day)` runs once per day (`aiAttempted` flag), merges validated AI outfits and records `suggested` history. `regenerateMood()` is local only.
- **Data access** goes through `src/data/repo.ts` only. Mutations call `invalidate('<key>')` so `useQuery` readers refetch (keys: `items`, `settings`, `plan:<day>`, `actions:<day>`).
- **Auth**: `App.tsx` gates everything behind `useSession()`. The app remounts per user (`key={userId}`) and the photo cache is cleared when the account changes.
- **History** (`history` table) drives variety: `suggested`, `worn`, `liked`, `skipped`. `buildContext()` turns it into cooldowns, recent-outfit keys, liked pairs and skipped outfits.
- **Engine weights** live in `WEIGHTS` in `engine/score.ts`. Tune them there and keep the tests green.

## AI integration

- The Worker uses the official `@anthropic-ai/sdk` with `client.messages.parse()` and `zodOutputFormat()` (structured outputs). The default model is `claude-haiku-5-5` (the `MODEL` var).
- Haiku 5.5: no `temperature`/`top_p`/`top_k`, no assistant prefill, thinking is adaptive by default (control it with `output_config.effort`; `low` for tagging, `medium` for daily). Always check `stop_reason === 'refusal'` and a null `parsed_output`.
- Auth: `verifyUser()` checks the Supabase JWT (`Authorization: Bearer`) against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (issuer, audience `authenticated`, role, expiry). Per-user cap via the `USAGE` KV binding.
- Never log request bodies (they contain photos). Return generic error codes to the client.

## Commands

```bash
npm run dev          # Vite dev server
npm run lint         # tsc --noEmit
npm test             # Vitest (engine)
npm run build        # type-check + production build to dist/
cd worker && npm run lint && npm test && npx wrangler dev
```

Run `npm run lint && npm test` (and `npm run lint` in `worker/` if you touched it) before you call a task done.

## Conventions

- TypeScript `strict`. Avoid `any`.
- Functional React components and hooks. Read data with `useQuery`, write through `repo`. No state library, no router (tab state lives in `App.tsx`).
- Tailwind CSS v4 for styling. No component library.
- Don't add dependencies without a clear reason, and prefer small libraries (bundle size matters on mobile).
- Conventional Commits (`feat:`, `fix:`, `chore:`...). Keep PRs small.
- Update the README when you add a feature, a setting or a cost.
