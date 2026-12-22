import { db, getSettings } from '../db';
import { buildContext } from '../engine/context';
import { generateForMood, generateLocalPlan } from '../engine/generate';
import { dayKey, outfitKey } from '../engine/util';
import { mergeOutfits } from '../engine/validate';
import type { DailyPlan, HistoryAction, HistoryEntry, Mood, Outfit } from '../types';
import { aiEnabled, buildDailyRequest, fetchDailyOutfits } from './ai';
import { fetchWeather } from './weather';

const HISTORY_LOOKBACK_MS = 60 * 86_400_000;

export async function currentDay(): Promise<string> {
  const s = await getSettings();
  return dayKey(new Date(), s.resetHour);
}

async function recentHistory(): Promise<HistoryEntry[]> {
  return db.history.where('at').above(Date.now() - HISTORY_LOOKBACK_MS).sortBy('at');
}

async function replaceSuggestions(plan: DailyPlan, onlyMood?: Mood): Promise<void> {
  await db.transaction('rw', db.history, async () => {
    await db.history
      .where('day')
      .equals(plan.day)
      .filter((h) => h.action === 'suggested' && (!onlyMood || h.mood === onlyMood))
      .delete();
    const now = Date.now();
    const rows: HistoryEntry[] = [];
    for (const [mood, outfits] of Object.entries(plan.moods) as [Mood, Outfit[]][]) {
      if (onlyMood && mood !== onlyMood) continue;
      for (const o of outfits) rows.push({ day: plan.day, mood, itemIds: o.itemIds, action: 'suggested', at: now });
    }
    await db.history.bulkAdd(rows);
  });
}

async function cleanup(today: string): Promise<void> {
  await db.plans.where('day').below(today).filter((p) => p.day < today).delete();
  await db.history.where('at').below(Date.now() - 180 * 86_400_000).delete();
}

let inFlight: Promise<DailyPlan> | null = null;

/** Today's plan from the cache, or a fresh local one (instant, offline). */
export function ensureTodayPlan(force = false): Promise<DailyPlan> {
  if (inFlight && !force) return inFlight;
  inFlight = (async () => {
    const s = await getSettings();
    const day = dayKey(new Date(), s.resetHour);
    const existing = await db.plans.get(day);
    if (existing && !force) return existing;

    const weather = existing?.weather ?? (await fetchWeather());
    const items = await db.items.toArray();
    const ctx = buildContext(await recentHistory(), day, weather);
    const plan: DailyPlan = {
      day,
      createdAt: Date.now(),
      weather,
      source: 'local',
      aiAttempted: false,
      moods: generateLocalPlan(items, s.moods, ctx, s.outfitsPerMood),
    };
    await db.plans.put(plan);
    await replaceSuggestions(plan);
    await cleanup(day);
    return plan;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

let aiInFlight: Promise<void> | null = null;

/** One AI call per day: upgrade the local plan with the stylist's picks. */
export function upgradeWithAi(day: string, force = false): Promise<void> {
  if (aiInFlight) return aiInFlight;
  aiInFlight = (async () => {
    const s = await getSettings();
    const plan = await db.plans.get(day);
    if (!plan || !aiEnabled(s) || (plan.aiAttempted && !force)) return;
    await db.plans.update(day, { aiAttempted: true, aiError: undefined });

    const items = await db.items.toArray();
    if (items.length < 3) return;
    const history = await recentHistory();
    const ctx = buildContext(history, day, plan.weather);
    try {
      const req = buildDailyRequest(items, history, day, ctx.season, s.moods, s.outfitsPerMood, plan.weather);
      const ai = await fetchDailyOutfits(s, req);
      const merged = mergeOutfits(ai, plan.moods, s.moods, items, ctx, s.outfitsPerMood);
      const next: DailyPlan = { ...plan, aiAttempted: true, moods: merged.moods, source: merged.source };
      await db.plans.put(next);
      await replaceSuggestions(next);
    } catch (e) {
      await db.plans.update(day, { aiError: e instanceof Error ? e.message : String(e) });
    }
  })().finally(() => {
    aiInFlight = null;
  });
  return aiInFlight;
}

/** New local picks for one mood, avoiding what is currently shown. */
export async function regenerateMood(day: string, mood: Mood): Promise<void> {
  const s = await getSettings();
  const plan = await db.plans.get(day);
  if (!plan) return;
  const items = await db.items.toArray();
  const ctx = buildContext(await recentHistory(), day, plan.weather);
  for (const [m, outfits] of Object.entries(plan.moods) as [Mood, Outfit[]][]) {
    if (m === mood) continue;
    for (const o of outfits) for (const id of o.itemIds) ctx.usedToday.set(id, (ctx.usedToday.get(id) ?? 0) + 1);
  }
  const exclude = new Set((plan.moods[mood] ?? []).map((o) => outfitKey(o.itemIds)));
  const outfits = generateForMood(items, mood, ctx, {
    count: s.outfitsPerMood,
    seed: `${day}:${mood}:${Date.now()}`,
    exclude,
  });
  const next: DailyPlan = { ...plan, moods: { ...plan.moods, [mood]: outfits } };
  await db.plans.put(next);
  await replaceSuggestions(next, mood);
}

export async function recordAction(day: string, mood: Mood, outfit: Outfit, action: HistoryAction): Promise<void> {
  const now = Date.now();
  await db.history.add({ day, mood, itemIds: outfit.itemIds, action, at: now });
  if (action === 'worn') {
    await db.items.where('id').anyOf(outfit.itemIds).modify({ lastWornAt: now });
  }
}
