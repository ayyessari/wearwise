import type { Category, Item, Mood, Outfit } from '../types';
import type { EngineContext } from './context';
import { outfitKey } from './util';

const MAX_PER_CATEGORY: Partial<Record<Category, number>> = { jewelry: 2 };

/** Structural check for an outfit, whoever produced it (the AI can be wrong). */
export function isValidOutfit(itemIds: string[], byId: Map<string, Item>, mood: Mood): boolean {
  if (new Set(itemIds).size !== itemIds.length) return false;
  const items = itemIds.map((id) => byId.get(id));
  if (items.some((i) => !i)) return false;

  const counts = new Map<Category, number>();
  for (const i of items as Item[]) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  for (const [cat, n] of counts) if (n > (MAX_PER_CATEGORY[cat] ?? 1)) return false;

  const has = (c: Category) => (counts.get(c) ?? 0) > 0;
  if (!has('shoes')) return false;
  const separates = has('top') && has('bottom') && !has('one-piece');
  const onePiece = has('one-piece') && !has('top') && !has('bottom');
  if (!separates && !onePiece) return false;

  // Guard rails against clear mood mismatches.
  if ((mood === 'classy' || mood === 'work') && (items as Item[]).some((i) => i.formality < 2)) return false;
  if (mood === 'sport' && (items as Item[]).some((i) => i.formality > 2 && !i.moods.includes('sport'))) return false;
  return true;
}

export interface AiOutfit {
  mood: Mood;
  itemIds: string[];
  note: string;
}

/**
 * Keep valid, non-repeated AI outfits for each mood and top up with local picks.
 */
export function mergeOutfits(
  ai: AiOutfit[],
  local: Record<Mood, Outfit[]>,
  moods: Mood[],
  items: Item[],
  ctx: EngineContext,
  perMood: number,
): { moods: Record<Mood, Outfit[]>; source: 'ai' | 'local' | 'mixed' } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const result = {} as Record<Mood, Outfit[]>;
  let aiCount = 0;
  let localCount = 0;

  for (const mood of moods) {
    const seen = new Set<string>();
    const list: Outfit[] = [];
    for (const o of ai.filter((x) => x.mood === mood)) {
      const key = outfitKey(o.itemIds);
      if (list.length >= perMood || seen.has(key) || ctx.recentOutfits.has(key)) continue;
      if (!isValidOutfit(o.itemIds, byId, mood)) continue;
      seen.add(key);
      list.push({ itemIds: o.itemIds, note: o.note, source: 'ai' });
      aiCount++;
    }
    for (const o of local[mood] ?? []) {
      const key = outfitKey(o.itemIds);
      if (list.length >= perMood || seen.has(key)) continue;
      seen.add(key);
      list.push(o);
      localCount++;
    }
    result[mood] = list;
  }
  const source = aiCount === 0 ? 'local' : localCount === 0 ? 'ai' : 'mixed';
  return { moods: result, source };
}
