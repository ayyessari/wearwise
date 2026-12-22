# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, and others) working in this repo. Read the [README.md](README.md) for the product and architecture.

## Project summary

WearWise is a single-user, mobile-first **PWA**. The user photographs clothing items one at a time. Every day (reset at 06:00 by default) the home page shows outfits per mood (classy, casual, sport, work, night-out). The core runs **entirely on the device**. AI is optional and goes through a Cloudflare Worker that calls Claude.

## Hard constraints

1. **$0 baseline.** Don't add paid services, servers or databases. Every feature must work offline without AI.
2. **Local-first.** Data and photos live in IndexedDB (Dexie). No backend is needed for core flows.
3. **Secrets.** The Anthropic API key exists only as a Worker secret (`wrangler secret put`). Never put keys in the repo, in `VITE_*` env vars, in the app bundle, in logs or in backups. `.dev.vars` and `.env*` are gitignored. Keep them that way.
4. **One AI call per day** for the daily plan (plus explicit user actions: tagging a photo, "New day"). Never call the AI in a loop or on every render.
5. **Never trust AI output.** Every AI outfit goes through `isValidOutfit` / `mergeOutfits` (`src/engine/validate.ts`). The Worker also drops unknown ids.
6. **Text only for the stylist.** `/daily` receives metadata, never photos.
7. **Excluded categories:** socks and underwear. Don't add them.
8. **Mobile first.** Design for a 375 px viewport, touch targets ≥ 44 px, and respect safe-area insets. iOS Safari is the strictest platform: test against it (e.g. no WebP encoding from canvas, so use JPEG).

## Layout

```
src/
  app/          pages: TodayPage, WardrobePage, AddItemPage, SettingsPage
  components/   ItemForm, OutfitCard, ItemImage, Chips
  db/           Dexie schema (never edit an existing version(); add a new one with a migration)
  engine/       pure TS, no DOM/IO: color, context, score, generate, validate, util (+ engine.test.ts)
  services/     daily (plan orchestration), ai (Worker client), weather (Open-Meteo), backup
  vision/       image resize/encode, dominant-color extraction
  types/        domain types and enums
worker/         Cloudflare Worker (AI proxy): src/index.ts, wrangler.jsonc
.github/workflows/deploy.yml   lint + test + build → GitHub Pages; Worker deploy if CLOUDFLARE_API_TOKEN is set
```

## Key flows

- **Daily plan** (`services/daily.ts`): `ensureTodayPlan()` builds a local plan for `dayKey(now, resetHour)` if none exists. Then `upgradeWithAi(day)` runs once per day (`aiAttempted` flag), merges validated AI outfits and records `suggested` history. `regenerateMood()` is local only.
- **History** (`history` table) drives variety: `suggested`, `worn`, `liked`, `skipped`. `buildContext()` turns it into cooldowns, recent-outfit keys, liked pairs and skipped outfits.
- **Engine weights** live in `WEIGHTS` in `engine/score.ts`. Tune them there and keep the tests green.

## AI integration

- The Worker uses the official `@anthropic-ai/sdk` with `client.messages.parse()` and `zodOutputFormat()` (structured outputs). The default model is `claude-haiku-5-5` (the `MODEL` var).
- Haiku 5.5: no `temperature`/`top_p`/`top_k`, no assistant prefill, thinking is adaptive by default (control it with `output_config.effort`; `low` for tagging, `medium` for daily). Always check `stop_reason === 'refusal'` and a null `parsed_output`.
- Never log request bodies (they contain photos). Return generic error codes to the client.

## Commands

```bash
npm run dev          # Vite dev server
npm run lint         # tsc --noEmit
npm test             # Vitest (engine)
npm run build        # type-check + production build to dist/
cd worker && npm run lint && npx wrangler dev
```

Run `npm run lint && npm test` (and `npm run lint` in `worker/` if you touched it) before you call a task done.

## Conventions

- TypeScript `strict`. Avoid `any`.
- Functional React components and hooks. Use Dexie `useLiveQuery` for data. No state library, no router (tab state lives in `App.tsx`).
- Tailwind CSS v4 for styling. No component library.
- Don't add dependencies without a clear reason, and prefer small libraries (bundle size matters on mobile).
- Conventional Commits (`feat:`, `fix:`, `chore:`...). Keep PRs small.
- Update the README when you add a feature, a setting or a cost.
