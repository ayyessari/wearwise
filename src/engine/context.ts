import type { HistoryEntry, Season, Weather } from '../types';
import { daysBetween, outfitKey, pairKey } from './util';

export const HISTORY_WINDOW_DAYS = 14;

export interface RecentUse {
  daysAgo: number;
  worn: boolean;
}

export interface EngineContext {
  day: string;
  season: Season;
  weather?: Weather;
  /** itemId -> most recent suggestion/wear in the window. */
  recentUse: Map<string, RecentUse>;
  /** Outfit keys suggested or worn in the window (no exact repeats). */
  recentOutfits: Set<string>;
  /** Item pair -> number of likes/wears that contained it. */
  likedPairs: Map<string, number>;
  skippedOutfits: Set<string>;
  /** Items already used by other moods while building today's plan. */
  usedToday: Map<string, number>;
}

export function seasonFor(day: string, southernHemisphere = false): Season {
  const month = Number(day.slice(5, 7)); // 1..12
  const north: Season[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  const s = north[month - 1]!;
  if (!southernHemisphere) return s;
  const flip: Record<Season, Season> = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' };
  return flip[s];
}

export function buildContext(history: HistoryEntry[], day: string, weather?: Weather): EngineContext {
  const ctx: EngineContext = {
    day,
    season: seasonFor(day),
    weather,
    recentUse: new Map(),
    recentOutfits: new Set(),
    likedPairs: new Map(),
    skippedOutfits: new Set(),
    usedToday: new Map(),
  };

  for (const h of history) {
    const daysAgo = daysBetween(h.day, day);
    if (daysAgo < 0) continue;
    const key = outfitKey(h.itemIds);

    if (h.action === 'skipped') {
      ctx.skippedOutfits.add(key);
      continue;
    }
    if (h.action === 'liked' || h.action === 'worn') {
      for (let i = 0; i < h.itemIds.length; i++)
        for (let j = i + 1; j < h.itemIds.length; j++) {
          const p = pairKey(h.itemIds[i]!, h.itemIds[j]!);
          ctx.likedPairs.set(p, (ctx.likedPairs.get(p) ?? 0) + 1);
        }
    }
    if (daysAgo > HISTORY_WINDOW_DAYS || daysAgo === 0 || h.action === 'liked') continue;

    ctx.recentOutfits.add(key);
    for (const id of h.itemIds) {
      const prev = ctx.recentUse.get(id);
      const worn = h.action === 'worn';
      if (!prev || daysAgo < prev.daysAgo || (daysAgo === prev.daysAgo && worn)) {
        ctx.recentUse.set(id, { daysAgo, worn: worn || (prev?.worn ?? false) });
      }
    }
  }
  return ctx;
}
