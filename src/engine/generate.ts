import type { Item, Mood, Outfit } from '../types';
import type { EngineContext } from './context';
import { fitsMood, scoreOutfit, WEIGHTS } from './score';
import { seededRandom } from './util';

const MAX_BASES = 2500;

interface Candidate {
  items: Item[];
  score: number;
}

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/** Add the single best optional item from `pool` (or nothing) to the outfit. */
function bestWith(items: Item[], pool: Item[], mood: Mood, ctx: EngineContext, required: boolean): Item[] {
  let best = items;
  let bestScore = required && pool.length ? -Infinity : scoreOutfit(items, mood, ctx);
  for (const extra of pool) {
    const next = [...items, extra];
    const s = scoreOutfit(next, mood, ctx);
    if (s > bestScore) {
      best = next;
      bestScore = s;
    }
  }
  return best;
}

function coreOverlap(a: Item[], b: Item[]): number {
  const ids = new Set(a.filter((i) => i.category !== 'shoes' && i.category !== 'watch').map((i) => i.id));
  return b.filter((i) => ids.has(i.id)).length;
}

export interface GenerateOptions {
  count?: number;
  seed?: string;
  /** Outfit keys to avoid (e.g. the ones currently shown, when regenerating). */
  exclude?: Set<string>;
}

/** Local, deterministic outfit generator for one mood. */
export function generateForMood(all: Item[], mood: Mood, ctx: EngineContext, opts: GenerateOptions = {}): Outfit[] {
  const count = opts.count ?? 3;
  const rand = seededRandom(opts.seed ?? `${ctx.day}:${mood}`);
  const pool = all.filter((i) => fitsMood(i, mood));
  const by = (c: Item['category']) => pool.filter((i) => i.category === c);

  const tops = by('top');
  const bottoms = by('bottom');
  const onePieces = by('one-piece');
  const shoes = by('shoes');
  const outer = by('outerwear');
  const watches = by('watch');
  if (!shoes.length) return [];

  let bases: Item[][] = [];
  for (const s of shoes) {
    for (const t of tops) for (const b of bottoms) bases.push([t, b, s]);
    for (const o of onePieces) bases.push([o, s]);
  }
  if (!bases.length) return [];
  if (bases.length > MAX_BASES) bases = shuffleInPlace(bases, rand).slice(0, MAX_BASES);

  const needOuter =
    !!ctx.weather && ((ctx.weather.tMin + ctx.weather.tMax) / 2 < 12 || ctx.weather.rainChance >= 70);

  const candidates: Candidate[] = bases.map((base) => {
    let items = bestWith(base, outer, mood, ctx, needOuter);
    items = bestWith(items, watches, mood, ctx, false);
    const score = scoreOutfit(items, mood, ctx) + rand() * WEIGHTS.jitter;
    return { items, score };
  });
  candidates.sort((a, b) => b.score - a.score);

  const exclude = opts.exclude ?? new Set<string>();
  const keyOf = (c: Candidate) => c.items.map((i) => i.id).sort().join('|');
  const picked: Candidate[] = [];
  // Pass 1: no shared core pieces. Pass 2: allow one shared piece. Pass 3: anything.
  for (const maxOverlap of [0, 1, Infinity]) {
    for (const c of candidates) {
      if (picked.length >= count) break;
      if (picked.includes(c) || exclude.has(keyOf(c))) continue;
      if (picked.every((p) => coreOverlap(p.items, c.items) <= maxOverlap)) picked.push(c);
    }
    if (picked.length >= count) break;
  }

  return picked.map((c) => ({
    itemIds: c.items.map((i) => i.id),
    score: Math.round(c.score),
    source: 'local' as const,
  }));
}

/** Build every mood for the day, spreading items across moods. */
export function generateLocalPlan(
  items: Item[],
  moods: Mood[],
  ctx: EngineContext,
  perMood: number,
): Record<Mood, Outfit[]> {
  const result = {} as Record<Mood, Outfit[]>;
  for (const mood of moods) {
    const outfits = generateForMood(items, mood, ctx, { count: perMood });
    result[mood] = outfits;
    for (const o of outfits) for (const id of o.itemIds) ctx.usedToday.set(id, (ctx.usedToday.get(id) ?? 0) + 1);
  }
  return result;
}
