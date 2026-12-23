import * as repo from '../data/repo';
import { buildContext } from '../engine/context';
import { generateForMood, generateLocalPlan } from '../engine/generate';
import { dayKey, outfitKey } from '../engine/util';
import { mergeOutfits } from '../engine/validate';
import type { DailyPlan, HistoryAction, Mood, Outfit } from '../types';
import { aiEnabled, buildDailyRequest, fetchDailyOutfits } from './ai';
import { fetchWeather } from './weather';

const HISTORY_LOOKBACK_MS = 60 * 86_400_000;

export async function currentDay(): Promise<string> {
  const s = await repo.getSettings();
  return dayKey(new Date(), s.resetHour);
}

const recentHistory = () => repo.listHistory(Date.now() - HISTORY_LOOKBACK_MS);

async function replaceSuggestions(plan: DailyPlan, onlyMood?: Mood): Promise<void> {
  await repo.deleteSuggestions(plan.day, onlyMood);
  const rows = (Object.entries(plan.moods) as [Mood, Outfit[]][])
    .filter(([mood]) => !onlyMood || mood === onlyMood)
    .flatMap(([mood, outfits]) => outfits.map((o) => ({ day: plan.day, mood, itemIds: o.itemIds, action: 'suggested' as const })));
  await repo.addHistory(rows);
}

let inFlight: Promise<DailyPlan> | null = null;

/**
 * Today's plan, or a fresh local one. Always built from the user's *current*
 * wardrobe, so items added since the last plan are included.
 */
export function ensureTodayPlan(force = false): Promise<DailyPlan> {
  if (inFlight && !force) return inFlight;
  inFlight = (async () => {
    const s = await repo.getSettings();
    const day = dayKey(new Date(), s.resetHour);
    const existing = await repo.getPlan(day);
    if (existing && !force) return existing;

    const weather = existing?.weather ?? (await fetchWeather());
    const items = await repo.listItems();
    const ctx = buildContext(await recentHistory(), day, weather);
    const plan: DailyPlan = {
      day,
      createdAt: Date.now(),
      weather,
      source: 'local',
      aiAttempted: false,
      itemCount: items.length,
      moods: generateLocalPlan(items, s.moods, ctx, s.outfitsPerMood),
    };
    await repo.putPlan(plan);
    await replaceSuggestions(plan);
    await repo.deletePlansBefore(day);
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
    const s = await repo.getSettings();
    const plan = await repo.getPlan(day);
    if (!plan || !aiEnabled() || (plan.aiAttempted && !force)) return;
    await repo.putPlan({ ...plan, aiAttempted: true, aiError: undefined });

    const items = await repo.listItems();
    if (items.length < 3) return;
    const history = await recentHistory();
    const ctx = buildContext(history, day, plan.weather);
    try {
      const req = buildDailyRequest(items, history, day, ctx.season, s.moods, s.outfitsPerMood, plan.weather);
      const ai = await fetchDailyOutfits(req);
      const merged = mergeOutfits(ai, plan.moods, s.moods, items, ctx, s.outfitsPerMood);
      const next: DailyPlan = { ...plan, aiAttempted: true, moods: merged.moods, source: merged.source };
      await repo.putPlan(next);
      await replaceSuggestions(next);
    } catch (e) {
      await repo.putPlan({ ...plan, aiAttempted: true, aiError: e instanceof Error ? e.message : String(e) });
    }
  })().finally(() => {
    aiInFlight = null;
  });
  return aiInFlight;
}

/** New local picks for one mood, avoiding what is currently shown. */
export async function regenerateMood(day: string, mood: Mood): Promise<void> {
  const s = await repo.getSettings();
  const plan = await repo.getPlan(day);
  if (!plan) return;
  const items = await repo.listItems();
  const ctx = buildContext(await recentHistory(), day, plan.weather);
  for (const [m, outfits] of Object.entries(plan.moods) as [Mood, Outfit[]][]) {
    if (m === mood) continue;
    for (const o of outfits) for (const id of o.itemIds) ctx.usedToday.set(id, (ctx.usedToday.get(id) ?? 0) + 1);
  }
  const exclude = new Set((plan.moods[mood] ?? []).map((o) => outfitKey(o.itemIds)));
  const outfits = generateForMood(items, mood, ctx, { count: s.outfitsPerMood, seed: `${day}:${mood}:${Date.now()}`, exclude });
  const next: DailyPlan = { ...plan, moods: { ...plan.moods, [mood]: outfits } };
  await repo.putPlan(next);
  await replaceSuggestions(next, mood);
}

export async function recordAction(day: string, mood: Mood, outfit: Outfit, action: HistoryAction): Promise<void> {
  await repo.addHistory([{ day, mood, itemIds: outfit.itemIds, action }]);
  if (action === 'worn') await repo.markWorn(outfit.itemIds);
}
