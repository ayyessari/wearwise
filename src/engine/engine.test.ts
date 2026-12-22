import { describe, expect, it } from 'vitest';
import type { HistoryEntry, Item } from '../types';
import { colorName, harmony, isLoud, isNeutral } from './color';
import { buildContext, seasonFor } from './context';
import { generateForMood, generateLocalPlan } from './generate';
import { fitsMood, scoreOutfit } from './score';
import { dayKey, outfitKey } from './util';
import { isValidOutfit, mergeOutfits } from './validate';

let n = 0;
function item(p: Partial<Item> & Pick<Item, 'category'>): Item {
  n++;
  return {
    id: p.id ?? `i${n}`,
    colors: ['#808080'],
    pattern: 'solid',
    formality: 3,
    warmth: 3,
    seasons: [],
    moods: [],
    imageId: 'x',
    thumbId: 'x',
    createdAt: 0,
    ...p,
  };
}

const DAY = '2026-12-22';

function wardrobe(): Item[] {
  return [
    item({ id: 'shirt', category: 'top', colors: ['#ffffff'], formality: 4 }),
    item({ id: 'polo', category: 'top', colors: ['#1f2a44'], formality: 3 }),
    item({ id: 'tee', category: 'top', colors: ['#e11d48'], formality: 2 }),
    item({ id: 'gymtee', category: 'top', colors: ['#111111'], formality: 1, moods: ['sport'] }),
    item({ id: 'chinos', category: 'bottom', colors: ['#c8b08a'], formality: 4 }),
    item({ id: 'jeans', category: 'bottom', colors: ['#3b5b80'], formality: 2 }),
    item({ id: 'joggers', category: 'bottom', colors: ['#222222'], formality: 1, moods: ['sport'] }),
    item({ id: 'oxfords', category: 'shoes', colors: ['#3d2314'], formality: 5 }),
    item({ id: 'sneakers', category: 'shoes', colors: ['#fafafa'], formality: 2 }),
    item({ id: 'runners', category: 'shoes', colors: ['#2563eb'], formality: 1, moods: ['sport'] }),
    item({ id: 'coat', category: 'outerwear', colors: ['#1c1c1c'], formality: 4, warmth: 5 }),
    item({ id: 'watch', category: 'watch', colors: ['#c0c0c0'], formality: 4 }),
  ];
}

describe('color', () => {
  it('treats black, white, navy and beige as neutrals', () => {
    for (const c of ['#000000', '#ffffff', '#1f2a44', '#c8b08a', '#808080']) expect(isNeutral(c)).toBe(true);
    expect(isNeutral('#e11d48')).toBe(false);
  });
  it('scores neutrals as fully compatible and clashing hues lower', () => {
    expect(harmony('#ffffff', '#e11d48')).toBe(1);
    expect(harmony('#e11d48', '#84cc16')).toBeLessThan(0.5);
    expect(isLoud('#e11d48')).toBe(true);
  });
  it('names colors', () => {
    expect(colorName('#000000')).toBe('black');
    expect(colorName('#1f2a44')).toBe('navy');
  });
});

describe('dayKey', () => {
  it('starts the day at the reset hour', () => {
    expect(dayKey(new Date(2026, 11, 22, 5, 59), 6)).toBe('2026-12-21');
    expect(dayKey(new Date(2026, 11, 22, 6, 0), 6)).toBe('2026-12-22');
  });
  it('knows the season', () => {
    expect(seasonFor('2026-12-22')).toBe('winter');
    expect(seasonFor('2026-07-01', true)).toBe('winter');
  });
});

describe('fitsMood', () => {
  it('keeps sport items out of classy and formal items out of sport', () => {
    const w = wardrobe();
    const get = (id: string) => w.find((i) => i.id === id)!;
    expect(fitsMood(get('joggers'), 'classy')).toBe(false);
    expect(fitsMood(get('joggers'), 'sport')).toBe(true);
    expect(fitsMood(get('oxfords'), 'sport')).toBe(false);
    expect(fitsMood(get('oxfords'), 'classy')).toBe(true);
  });
});

describe('generateForMood', () => {
  it('returns nothing for an empty wardrobe or one without shoes', () => {
    const ctx = buildContext([], DAY);
    expect(generateForMood([], 'casual', ctx)).toEqual([]);
    const noShoes = wardrobe().filter((i) => i.category !== 'shoes');
    expect(generateForMood(noShoes, 'casual', ctx)).toEqual([]);
  });

  it('builds valid outfits for each mood', () => {
    const w = wardrobe();
    const byId = new Map(w.map((i) => [i.id, i]));
    for (const mood of ['classy', 'casual', 'sport', 'work'] as const) {
      const outfits = generateForMood(w, mood, buildContext([], DAY), { count: 2 });
      expect(outfits.length).toBeGreaterThan(0);
      for (const o of outfits) expect(isValidOutfit(o.itemIds, byId, mood)).toBe(true);
    }
  });

  it('is deterministic for the same day', () => {
    const w = wardrobe();
    const a = generateForMood(w, 'casual', buildContext([], DAY));
    const b = generateForMood(w, 'casual', buildContext([], DAY));
    expect(a).toEqual(b);
  });

  it('adds outerwear when it is cold', () => {
    const ctx = buildContext([], DAY, { tMin: 0, tMax: 6, rainChance: 10, summary: 'cold' });
    const [best] = generateForMood(wardrobe(), 'classy', ctx);
    expect(best!.itemIds).toContain('coat');
  });

  it('avoids repeating yesterday’s outfit', () => {
    const w = wardrobe();
    const [first] = generateForMood(w, 'classy', buildContext([], DAY), { count: 1 });
    const history: HistoryEntry[] = [
      { day: '2026-12-21', mood: 'classy', itemIds: first!.itemIds, action: 'worn', at: 0 },
    ];
    const [next] = generateForMood(w, 'classy', buildContext(history, DAY), { count: 1 });
    expect(outfitKey(next!.itemIds)).not.toBe(outfitKey(first!.itemIds));
  });

  it('penalises skipped outfits', () => {
    const w = wardrobe();
    const ids = ['shirt', 'chinos', 'oxfords'];
    const sel = w.filter((i) => ids.includes(i.id));
    const base = scoreOutfit(sel, 'classy', buildContext([], DAY));
    const skipped = scoreOutfit(sel, 'classy', buildContext([{ day: DAY, mood: 'classy', itemIds: ids, action: 'skipped', at: 0 }], DAY));
    expect(skipped).toBeLessThan(base);
  });
});

describe('plan + AI merge', () => {
  it('keeps valid AI outfits and replaces invalid ones with local picks', () => {
    const w = wardrobe();
    const ctx = buildContext([], DAY);
    const local = generateLocalPlan(w, ['classy'], ctx, 2);
    const merged = mergeOutfits(
      [
        { mood: 'classy', itemIds: ['shirt', 'chinos', 'oxfords', 'watch'], note: 'Sharp.' },
        { mood: 'classy', itemIds: ['shirt', 'ghost-item', 'oxfords'], note: 'Invalid' },
        { mood: 'classy', itemIds: ['shirt', 'joggers', 'runners'], note: 'Mismatch' },
      ],
      local,
      ['classy'],
      w,
      ctx,
      2,
    );
    expect(merged.moods.classy).toHaveLength(2);
    expect(merged.moods.classy[0]!.source).toBe('ai');
    expect(merged.source).toBe('mixed');
  });
});
