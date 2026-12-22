import type { Category, Item, Mood } from '../types';
import { CORE_CATEGORIES } from '../types';
import { harmony, isLoud } from './color';
import type { EngineContext } from './context';
import { outfitKey, pairKey } from './util';

/** All scoring weights in one place, so they're easy to tune. */
export const WEIGHTS = {
  color: 40,
  loud: 12,
  pattern: 12,
  formalitySpread: 5,
  moodRange: 6,
  warmth: 6,
  needOuterwear: 15,
  extraOuterwear: 12,
  season: 6,
  freshness: 12,
  repeat: 30,
  skipped: 40,
  likedPair: 3,
  likedMax: 10,
  usedToday: 6,
  jitter: 8,
};

/** Days before an item stops being penalised for recent use. */
const COOLDOWN_DAYS: Partial<Record<Category, number>> = { shoes: 2, watch: 2, outerwear: 2, bag: 2, belt: 2 };
const DEFAULT_COOLDOWN = 5;

export const MOOD_FORMALITY: Record<Mood, [number, number]> = {
  classy: [4, 5],
  work: [3, 5],
  casual: [1, 3],
  'night-out': [2, 4],
  sport: [1, 1],
};

export function fitsMood(item: Item, mood: Mood): boolean {
  if (item.moods.includes(mood)) return true;
  if (mood === 'sport') return item.formality === 1;
  if (item.moods.length > 0 && item.moods.every((m) => m === 'sport')) return false;
  const [lo, hi] = MOOD_FORMALITY[mood];
  return item.formality >= lo && item.formality <= hi;
}

export function desiredWarmth(avgTemp: number): number {
  if (avgTemp < 5) return 5;
  if (avgTemp < 12) return 4;
  if (avgTemp < 18) return 3;
  if (avgTemp < 24) return 2;
  return 1;
}

export function scoreOutfit(items: Item[], mood: Mood, ctx: EngineContext): number {
  let score = 100;
  const core = items.filter((i) => CORE_CATEGORIES.includes(i.category));
  const primaries = core.map((i) => i.colors[0]).filter((c): c is string => !!c);

  // Color harmony: average pairwise compatibility of main colors.
  if (primaries.length > 1) {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < primaries.length; i++)
      for (let j = i + 1; j < primaries.length; j++) {
        sum += harmony(primaries[i]!, primaries[j]!);
        n++;
      }
    score -= (1 - sum / n) * WEIGHTS.color;
  }

  const loud = primaries.filter(isLoud).length;
  if (loud > 1) score -= (loud - 1) * WEIGHTS.loud;

  const patterned = core.filter((i) => i.pattern !== 'solid').length;
  if (patterned > 1) score -= (patterned - 1) * WEIGHTS.pattern;

  // Formality: items should agree with each other and with the mood.
  const f = items.map((i) => i.formality);
  score -= (Math.max(...f) - Math.min(...f)) * WEIGHTS.formalitySpread;
  const [lo, hi] = MOOD_FORMALITY[mood];
  for (const i of items) {
    const off = i.formality < lo ? lo - i.formality : i.formality > hi ? i.formality - hi : 0;
    score -= off * WEIGHTS.moodRange;
  }

  // Weather.
  const hasOuter = items.some((i) => i.category === 'outerwear');
  if (ctx.weather) {
    const avg = (ctx.weather.tMin + ctx.weather.tMax) / 2;
    const base = core.filter((i) => i.category !== 'outerwear' && i.category !== 'shoes');
    if (base.length) {
      const w = base.reduce((s, i) => s + i.warmth, 0) / base.length + (hasOuter ? 1 : 0);
      score -= Math.abs(w - desiredWarmth(avg)) * WEIGHTS.warmth;
    }
    const needOuter = avg < 15 || ctx.weather.rainChance >= 60;
    if (needOuter && !hasOuter) score -= WEIGHTS.needOuterwear;
    if (hasOuter && avg > 22 && ctx.weather.rainChance < 60) score -= WEIGHTS.extraOuterwear;
  }

  for (const i of items) {
    if (i.seasons.length && !i.seasons.includes(ctx.season)) score -= WEIGHTS.season;

    // Freshness: penalise recently suggested/worn items, fading over the cooldown.
    const use = ctx.recentUse.get(i.id);
    if (use) {
      const cd = COOLDOWN_DAYS[i.category] ?? DEFAULT_COOLDOWN;
      const factor = Math.max(0, (cd - use.daysAgo + 1) / cd);
      score -= WEIGHTS.freshness * factor * (use.worn ? 1.25 : 1);
    }
    score -= (ctx.usedToday.get(i.id) ?? 0) * WEIGHTS.usedToday;
  }

  const key = outfitKey(items.map((i) => i.id));
  if (ctx.recentOutfits.has(key)) score -= WEIGHTS.repeat;
  if (ctx.skippedOutfits.has(key)) score -= WEIGHTS.skipped;

  let liked = 0;
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      liked += (ctx.likedPairs.get(pairKey(items[i]!.id, items[j]!.id)) ?? 0) * WEIGHTS.likedPair;
  score += Math.min(liked, WEIGHTS.likedMax);

  return score;
}
