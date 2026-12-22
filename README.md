# WearWise

Take photos of your clothes one by one. Every morning WearWise suggests fresh outfits for each mood: **Classy**, **Casual**, **Sport**, **Work** (and **Night out** if you turn it on).

It's a Progressive Web App (PWA). You open it in your phone's browser and *Add to Home Screen*, so there's nothing to publish on an app store. It runs for **$0/month**, or a few cents a month with the AI stylist.

---

## Features

- **Snap and tag**: photograph an item (a top, bottom, one-piece, jacket, shoes, watch, belt, bag, hat, glasses, jewelry or scarf). The app shrinks the photo, reads its main colors on your phone, and (with AI) fills in the category, name, pattern, material, formality, warmth, seasons and moods. You check the fields, then save.
- **Daily outfits on the home page**: each day starts at **06:00** (you can change this). On the first open of the day, the app:
  1. shows outfits from the built-in engine **instantly**, offline included;
  2. makes **one** AI call to get the stylist's picks for every mood, checks them, and swaps them in.
- **Never the same look**: no exact outfit repeats within 14 days, recently used pieces cool down, pieces are spread across moods, and forgotten items get pushed up.
- **Learns from you**: 👍 like, 👎 skip and **Wear** shape later suggestions.
- **Weather aware**: today's forecast from Open-Meteo (free, no key). It adds a coat when it's cold or rainy and drops it when it's hot.
- **Private**: everything is stored on your phone (IndexedDB). You can export and import a backup file.

## Architecture

```
 Phone: PWA (React + TypeScript + Vite, installable, works offline)
 ┌──────────────────────────────────────────────────────────┐
 │ Add item ─► resize + color extraction (canvas, k-means)  │
 │ Today ───► daily plan:  local engine (instant, offline)  │
 │                         └► AI upgrade, once per day      │
 │ IndexedDB (Dexie): items, photos, plans, history         │
 └───────────────┬──────────────────────────────────────────┘
                 │ HTTPS + X-App-Secret        (optional)
                 ▼
 Cloudflare Worker "wearwise-api" (free tier)
   /tag    photo ──► Claude Haiku 5.5 ──► item fields (structured JSON)
   /daily  wardrobe text + weather + history ──► outfits by mood (item ids only)
   holds ANTHROPIC_API_KEY as a secret · shared-secret auth · CORS · size limits · optional daily cap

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
| Storage | On-device IndexedDB | **$0** |
| Engine, colors, weather | On-device / Open-Meteo | **$0** |
| API proxy | Cloudflare Workers free tier | **$0** |
| AI tagging | Claude Haiku 5.5 ($0.10 / 1M input, $0.50 / 1M output) | ~$0.0003 per photo, so 100 items ≈ **$0.03** once |
| Daily AI outfits | Claude Haiku 5.5, one call per day | ~$0.0015 per day ≈ **$0.05/month** |

No Apple ($99/yr) or Google Play ($25) fees. To use a stronger stylist, set `MODEL` to `claude-sonnet-5-5` in `worker/wrangler.jsonc` (about $0.80/month).

## Setup

### 1. Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine unit tests
npm run build
```

### 2. Deploy the app (GitHub Pages)

1. Push to GitHub.
2. Go to **Settings → Pages → Source: GitHub Actions**. GitHub Pages needs a **public** repo on a free plan.
3. Every push to `main` runs lint, tests and the build, then deploys to `https://<user>.github.io/wearwise/`.

### 3. Deploy the AI proxy (optional, Cloudflare free account)

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY     # paste your key at the prompt: it is never stored in the repo
npx wrangler secret put APP_SHARED_SECRET     # any long random string, e.g. `openssl rand -hex 24`
npx wrangler deploy
```

If your GitHub username or Pages URL differs, edit `ALLOWED_ORIGINS` in `worker/wrangler.jsonc`.
Optional daily cap: `npx wrangler kv namespace create USAGE`, then uncomment the `kv_namespaces` block.
Optional auto-deploy: add the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets and CI deploys the Worker too.

For local Worker development, copy `worker/.dev.vars.example` to `worker/.dev.vars` (gitignored) and run `npm run dev` in `worker/`.

### 4. Install on your phone

Open the Pages URL, then:
- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** ⋮ → *Install app*

In the app, open **Settings → AI stylist**, paste the Worker URL and shared secret, and tap *Test connection*.

> **Your data lives on your phone.** Install the app to the home screen, because iOS can clear storage for sites that aren't installed. Use **Export backup** from time to time.

## Security

- The Claude API key exists **only** as a Cloudflare Worker secret. It is never in the repo, the app bundle or the phone.
- The app authenticates to the Worker with a shared secret (compared in constant time). CORS allows only your origins.
- Photos leave the phone only for AI tagging (downscaled to 768 px). The Worker doesn't store or log them.
- Backups don't include the shared secret.

## Roadmap

- [x] PWA shell, wardrobe, camera capture, color extraction, manual + AI tagging
- [x] Local outfit engine with variety, weather and feedback
- [x] Daily plan (06:00 reset) with a single AI call and validation
- [ ] On-device background removal for cleaner photos
- [ ] Scheduled 06:00 generation on the Worker plus a push notification ("Your outfits are ready")
- [ ] Optional cloud backup and sync (Cloudflare R2, 10 GB free)
- [ ] Outfit calendar and wear statistics

## License

MIT
