# WearWise

Take photos of your clothes one by one. Every morning WearWise suggests fresh outfits for each mood: **Classy**, **Casual**, **Sport**, **Work** (and **Night out** if you turn it on).

It's a Progressive Web App (PWA). You open it in your phone's browser and *Add to Home Screen*, so there's nothing to publish on an app store. Each person has their **own account**: their wardrobe is saved to the cloud permanently, works on any device, and nobody else can see it. It runs for **$0/month**, or a few cents a month with the AI stylist.

---

## Features

- **Accounts**: sign up with email and password (with a reset link if you forget it). Each user's items, photos, history and settings are isolated by the database itself (Postgres Row Level Security plus a private photo folder per user).
- **Snap and tag**: photograph an item (a top, bottom, one-piece, jacket, shoes, watch, belt, bag, hat, glasses, jewelry or scarf). The app shrinks the photo, reads its main colors on your phone, and (with AI) fills in the category, name, pattern, material, formality, warmth, seasons and moods. You check the fields, then save.
- **Daily outfits on the home page**: each day starts at **06:00** (you can change this). On the first open of the day, the app:
  1. shows outfits from the built-in engine **instantly**, offline included;
  2. makes **one** AI call to get the stylist's picks for every mood, checks them, and swaps them in.
- **Never the same look**: no exact outfit repeats within 14 days, recently used pieces cool down, pieces are spread across moods, and forgotten items get pushed up.
- **Learns from you**: 👍 like, 👎 skip and **Wear** shape later suggestions.
- **Weather aware**: today's forecast from Open-Meteo (free, no key). It adds a coat when it's cold or rainy and drops it when it's hot.
- **Your wardrobe grows with you**: items stay in your account forever. A pair of pants added next month is part of the very next outfits, and the Today page offers to refresh right away when you add something.
- **Fast and offline-friendly**: photos are cached on the device after the first load. You can export and import a backup file.

## Architecture

```
 Phone: PWA (React + TypeScript + Vite, installable)
 ┌──────────────────────────────────────────────────────────┐
 │ Sign in ─► Supabase Auth (email + password)              │
 │ Add item ─► resize + color extraction (canvas, k-means)  │
 │ Today ───► daily plan: local engine (instant)            │
 │                        └► AI upgrade, once per day       │
 │ Photo cache (IndexedDB) for speed / offline              │
 └──────┬──────────────────────────────────┬────────────────┘
        │ supabase-js (user's session)     │ HTTPS + Bearer <session token>
        ▼                                  ▼
 Supabase (free tier)                Cloudflare Worker "wearwise-api" (free tier)
   Postgres: items, history,           verifies the Supabase JWT (JWKS)
   plans, settings, RLS owner-only     per-user daily cap (KV)
   Storage: private "wardrobe"         /tag   photo ─► Claude Haiku 5.5 ─► item fields
   bucket, <user id>/ folders          /daily wardrobe text ─► outfits (item ids only)
                                       holds ANTHROPIC_API_KEY as a secret

 Open-Meteo ◄── weather (from the phone, no key)
```

### How matching works

**The local engine** (`src/engine/`) is pure, deterministic TypeScript:
1. It filters items by mood, using the item's moods or else its formality range (Classy 4–5, Work 3–5, Casual 1–3, Night out 2–4, Sport = athletic).
2. It builds `top + bottom + shoes` or `one-piece + shoes`, then adds the best outerwear and watch.
3. It scores each outfit on color harmony (neutrals match anything, analogous and complementary hues are good), loud colors, pattern clashes, consistent formality, weather and warmth, season, freshness (cooldowns), repeats, skips and likes.
4. It picks the top N with variety (no shared core pieces between the picks).

**The AI stylist** (`worker/src/index.ts`) gets your wardrobe as **text only** (ids, categories, color names, formality...), today's weather and the last 14 days of history. It returns outfits that reference only your item ids. The app then **checks every AI outfit** (the items exist, the structure is valid, the mood fits, it isn't a repeat) and fills any gaps with local picks. If the AI is down, you still get outfits.

## Cost

| Piece | Service | Cost |
|---|---|---|
| Hosting | GitHub Pages | **$0** |
| Accounts, database, photos | Supabase free tier (50k monthly users, 500 MB database, 1 GB photos ≈ 5,000+ items) | **$0** |
| Engine, colors, weather | On-device / Open-Meteo | **$0** |
| API proxy | Cloudflare Workers free tier | **$0** |
| AI tagging | Claude Haiku 5.5 ($0.10 / 1M input, $0.50 / 1M output) | ~$0.0003 per photo, so 100 items ≈ **$0.03** once |
| Daily AI outfits | Claude Haiku 5.5, one call per day | ~$0.0015 per day ≈ **$0.05/month** |

No Apple ($99/yr) or Google Play ($25) fees. To use a stronger stylist, set `MODEL` to `claude-sonnet-5-5` in `worker/wrangler.jsonc` (about $0.80/month).

## Setup

### 1. Supabase (accounts, database, photos)

1. Create a free project at [supabase.com](https://supabase.com).
2. Create the tables, security rules and photo bucket. Either paste `supabase/migrations/20261222000000_init.sql` into **SQL Editor → Run**, or use the CLI:
   ```bash
   brew install supabase/tap/supabase
   supabase login && supabase link --project-ref <project-ref> && supabase db push
   ```
3. **Authentication → URL Configuration**: set *Site URL* to `https://<user>.github.io/wearwise/` and add it to *Redirect URLs* (plus `http://localhost:5173/` for dev).
4. **Authentication → Sign In / Providers → Email**: keep *Confirm email* on (recommended). Supabase's built-in mailer only sends a few emails per hour, which is enough for a handful of users. Add custom SMTP (e.g. Resend, free tier) if you need more.
   - **Invite-only?** Turn off *Allow new users to sign up* and invite people from **Authentication → Users → Invite user**.
5. Copy **Project URL** and the **publishable key** (*Project Settings → API Keys*). Both are public by design: security comes from Row Level Security.

### 2. Run locally

```bash
cp .env.example .env.local   # fill in the Supabase values (and the Worker URL if you have one)
npm install
npm run dev                  # http://localhost:5173
npm test
```

### 3. Deploy the app (GitHub Pages)

1. **Settings → Pages → Source: GitHub Actions** (needs a public repo on a free plan).
2. **Settings → Secrets and variables → Actions → Variables**: add `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and (once the Worker is deployed) `API_URL`.
3. Every push to `main` runs lint, tests and the build, then deploys to `https://<user>.github.io/wearwise/`.
4. The **Supabase keep-alive** workflow pings the database daily so the free project never pauses.

### 4. Deploy the AI proxy (optional, Cloudflare free account)

```bash
cd worker
npm install
npx wrangler login
npx wrangler kv namespace create USAGE        # then paste the id into wrangler.jsonc (kv_namespaces)
# edit wrangler.jsonc: SUPABASE_URL = your project URL; ALLOWED_ORIGINS if your Pages URL differs
npx wrangler secret put ANTHROPIC_API_KEY     # paste your key at the prompt: it is never stored in the repo
npx wrangler deploy                           # prints the Worker URL → set it as the API_URL variable
```

Optional auto-deploy: add the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets and CI deploys the Worker too.

### 5. Install on your phone

Open the Pages URL, then:
- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** ⋮ → *Install app*

Create an account and start adding items. If you used WearWise before accounts existed, **Settings → Upload to my account** moves the items stored on that phone into your account.

## Security

- **User isolation is enforced by the database**, not just the app: every table has an owner-only Row Level Security policy (`auth.uid() = user_id`), and photos live in a private bucket where each user can only read and write `<their user id>/…`. Signed-out (anon) access to the tables is revoked.
- The Claude API key exists **only** as a Cloudflare Worker secret. It is never in the repo, the app bundle or the phone.
- The Worker accepts only valid Supabase session tokens (signature, issuer, audience and expiry are checked against the project's JWKS), with a per-user daily cap. CORS allows only your origins.
- The Supabase URL and publishable key in the app are public by design.
- Photos are sent to the AI only for tagging (downscaled to 768 px). The Worker doesn't store or log them.

## Roadmap

- [x] PWA shell, wardrobe, camera capture, color extraction, manual + AI tagging
- [x] Local outfit engine with variety, weather and feedback
- [x] Daily plan (06:00 reset) with a single AI call and validation
- [x] Accounts with per-user cloud storage (Supabase Auth, Postgres RLS, private Storage)
- [ ] On-device background removal for cleaner photos
- [ ] Scheduled 06:00 generation on the Worker plus a push notification ("Your outfits are ready")
- [ ] Sign in with Google / Apple
- [ ] Outfit calendar and wear statistics

## License

MIT
