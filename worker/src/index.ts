/**
 * WearWise API: a tiny proxy between the PWA and the Claude API.
 * - Holds the Anthropic API key as a Worker secret (never sent to the client).
 * - Only signed-in users: verifies the Supabase access token (JWT) on every call.
 * - Per-user daily request cap via a KV namespace bound as USAGE.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';

interface Env {
  ANTHROPIC_API_KEY: string;
  /** e.g. https://<project-ref>.supabase.co */
  SUPABASE_URL: string;
  /** Comma-separated list of allowed browser origins. */
  ALLOWED_ORIGINS: string;
  MODEL?: string;
  /** AI calls allowed per user per day. */
  USER_DAILY_LIMIT?: string;
  USAGE?: KVNamespace;
}

const CATEGORIES = ['top', 'bottom', 'one-piece', 'outerwear', 'shoes', 'watch', 'belt', 'bag', 'hat', 'glasses', 'jewelry', 'scarf'] as const;
const MOODS = ['classy', 'casual', 'sport', 'work', 'night-out'] as const;
const PATTERNS = ['solid', 'stripe', 'check', 'print', 'other'] as const;
const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;

const MAX_IMAGE_B64 = 3_000_000;
const MAX_BODY = 3_500_000;

// ---------- Schemas ----------

const TagRequest = z.object({
  image: z.string().min(100).max(MAX_IMAGE_B64),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
});

const TagOutput = z.object({
  category: z.enum(CATEGORIES),
  subcategory: z.string().describe('Short specific name, e.g. "white oxford shirt", "chelsea boots"'),
  pattern: z.enum(PATTERNS),
  material: z.string().describe('Main material, e.g. cotton, denim, wool, leather. Empty if unclear.'),
  formality: z.number().int().describe('1 = gym, 2 = relaxed, 3 = smart casual, 4 = smart, 5 = formal'),
  warmth: z.number().int().describe('1 = very light (summer) to 5 = very warm (winter)'),
  seasons: z.array(z.enum(SEASONS)),
  moods: z.array(z.enum(MOODS)),
});

const DailyRequest = z.object({
  day: z.string().max(10),
  season: z.enum(SEASONS),
  weather: z
    .object({ tMin: z.number(), tMax: z.number(), rainChance: z.number(), summary: z.string().max(40) })
    .optional(),
  moods: z.array(z.enum(MOODS)).min(1).max(5),
  perMood: z.number().int().min(1).max(5),
  items: z
    .array(
      z.object({
        id: z.string().max(40),
        category: z.enum(CATEGORIES),
        name: z.string().max(80).optional(),
        colors: z.array(z.string().max(30)).max(4),
        pattern: z.enum(PATTERNS),
        material: z.string().max(40).optional(),
        formality: z.number(),
        warmth: z.number(),
        seasons: z.array(z.enum(SEASONS)),
        moods: z.array(z.enum(MOODS)),
      }),
    )
    .min(1)
    .max(600),
  recent: z
    .array(
      z.object({
        day: z.string().max(10),
        mood: z.enum(MOODS),
        action: z.string().max(12),
        itemIds: z.array(z.string().max(40)).max(12),
      }),
    )
    .max(200),
});

const DailyOutput = z.object({
  outfits: z.array(
    z.object({
      mood: z.enum(MOODS),
      itemIds: z.array(z.string()),
      note: z.string().describe('One short sentence (max 20 words) on why the outfit works'),
    }),
  ),
});

// ---------- Prompts ----------

const TAG_SYSTEM = `You catalogue clothing for a personal wardrobe app. The photo shows one clothing item or accessory, usually on a plain background. Describe that item; if several are visible, describe the most prominent one.

- category: "one-piece" covers dresses, jumpsuits and overalls; "outerwear" covers jackets, coats, blazers worn over a top, and cardigans worn as a layer. Hoodies and sweaters are "top".
- formality: 1 gym/athletic, 2 relaxed (graphic tee, joggers, slides), 3 smart casual (polo, chinos, clean sneakers), 4 smart (dress shirt, blazer, loafers), 5 formal (suit, tuxedo, dress shoes).
- warmth: how warm the item is to wear, 1 to 5.
- seasons: the seasons it suits; use all four for year-round basics.
- moods: every mood it can work for among classy, casual, sport, work, night-out.`;

const DAILY_SYSTEM = `You are a personal stylist. Each morning you put together outfits from the user's own wardrobe, for each requested mood.

Rules for every outfit:
- Use only item ids from the wardrobe list. Never invent items.
- Exactly one pair of shoes, plus either one top and one bottom, or one one-piece.
- Optional: one outerwear piece, one watch, and other accessories (at most one per category, up to two jewelry pieces).
- Add outerwear when the average temperature is under 15°C or the rain chance is 60% or more; leave it out when it is hot and dry.
- Match the mood: classy is elegant and polished, work is office-appropriate, casual is relaxed, sport is athletic only, night-out is stylish evening wear.
- Combine colors and patterns with care: neutrals go with anything, at most one bold color and one bold pattern per outfit, keep formality consistent across pieces.

Variety matters as much as style:
- Never repeat an exact outfit from the recent history.
- Avoid pieces suggested or worn in the last two days when other good options exist, and favour pieces not used for a while.
- Spread pieces across moods so the same item does not appear in every mood today, and make the outfits within a mood clearly different from each other.
- Lean towards combinations the user liked or wore, and away from ones they skipped.

Return up to the requested number of outfits per mood. If the wardrobe cannot make a good outfit for a mood, return fewer for it rather than a poor one. Each note is one short, friendly sentence on why the outfit works.`;

// ---------- HTTP helpers ----------

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Verifies the Supabase access token and returns the user id, or null. */
export async function verifyUser(req: Request, env: Env): Promise<string | null> {
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !env.SUPABASE_URL) return null;
  const issuer = `${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1`;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: 'authenticated' });
    return typeof payload.sub === 'string' && payload.role === 'authenticated' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Returns false when this user's cap for today is reached. No-op without a USAGE KV binding. */
async function withinDailyLimit(env: Env, userId: string): Promise<boolean> {
  if (!env.USAGE) return true;
  const key = `usage:${userId}:${new Date().toISOString().slice(0, 10)}`;
  const used = Number((await env.USAGE.get(key)) ?? 0);
  if (used >= Number(env.USER_DAILY_LIMIT ?? 30)) return false;
  await env.USAGE.put(key, String(used + 1), { expirationTtl: 3 * 86400 });
  return true;
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

function model(env: Env): string {
  return env.MODEL || 'claude-haiku-5-5';
}

// ---------- Handlers ----------

async function handleTag(body: unknown, env: Env): Promise<z.infer<typeof TagOutput>> {
  const input = TagRequest.safeParse(body);
  if (!input.success) throw new HttpError(400, 'invalid_request');

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.parse({
    model: model(env),
    max_tokens: 4096,
    output_config: { effort: 'low', format: zodOutputFormat(TagOutput) },
    system: TAG_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.data.mediaType, data: input.data.image } },
          { type: 'text', text: 'Describe this item.' },
        ],
      },
    ],
  });
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'refused');
  if (!res.parsed_output) throw new HttpError(502, 'unparseable_response');

  const out = res.parsed_output;
  const clamp = (n: number) => Math.min(5, Math.max(1, Math.round(n)));
  return { ...out, formality: clamp(out.formality), warmth: clamp(out.warmth) };
}

async function handleDaily(body: unknown, env: Env): Promise<z.infer<typeof DailyOutput>> {
  const input = DailyRequest.safeParse(body);
  if (!input.success) throw new HttpError(400, 'invalid_request');
  const req = input.data;

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.parse({
    model: model(env),
    max_tokens: 16000,
    output_config: { effort: 'medium', format: zodOutputFormat(DailyOutput) },
    system: DAILY_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          'Plan my outfits for today.',
          `Date: ${req.day} (${req.season})`,
          req.weather
            ? `Weather: ${req.weather.summary}, ${req.weather.tMin}–${req.weather.tMax}°C, rain chance ${req.weather.rainChance}%`
            : 'Weather: unknown',
          `Moods: ${req.moods.join(', ')}. Up to ${req.perMood} outfits per mood.`,
          '',
          '<wardrobe>',
          JSON.stringify(req.items),
          '</wardrobe>',
          '',
          '<recent_history>',
          JSON.stringify(req.recent),
          '</recent_history>',
        ].join('\n'),
      },
    ],
  });
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'refused');
  if (!res.parsed_output) throw new HttpError(502, 'unparseable_response');

  // Drop anything that references unknown items or moods not requested.
  const ids = new Set(req.items.map((i) => i.id));
  const moods = new Set(req.moods);
  return {
    outfits: res.parsed_output.outfits.filter((o) => moods.has(o.mood) && o.itemIds.length > 0 && o.itemIds.every((id) => ids.has(id))),
  };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const { pathname } = new URL(req.url);
    try {
      const userId = await verifyUser(req, env);
      if (!userId) throw new HttpError(401, 'unauthorized');

      if (req.method === 'GET' && pathname === '/health') return json({ ok: true, model: model(env) }, 200, cors);
      if (req.method !== 'POST' || (pathname !== '/tag' && pathname !== '/daily')) throw new HttpError(404, 'not_found');

      if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) throw new HttpError(413, 'too_large');
      const text = await req.text();
      if (text.length > MAX_BODY) throw new HttpError(413, 'too_large');
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new HttpError(400, 'invalid_json');
      }

      if (!(await withinDailyLimit(env, userId))) throw new HttpError(429, 'daily_limit_reached');

      const result = pathname === '/tag' ? await handleTag(body, env) : await handleDaily(body, env);
      return json(result, 200, cors);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code }, e.status, cors);
      if (e instanceof Anthropic.APIError) {
        // Log the status only: never log request bodies (they contain photos).
        console.error('Claude API error', e.status);
        return json({ error: 'upstream_error' }, 502, cors);
      }
      console.error('Unexpected error', e instanceof Error ? e.message : 'unknown');
      return json({ error: 'internal_error' }, 500, cors);
    }
  },
} satisfies ExportedHandler<Env>;
