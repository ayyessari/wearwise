import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OutfitCard } from '../components/OutfitCard';
import { db, getSettings } from '../db';
import { outfitKey } from '../engine/util';
import { aiEnabled } from '../services/ai';
import { currentDay, ensureTodayPlan, recordAction, regenerateMood, upgradeWithAi } from '../services/daily';
import type { HistoryAction, Mood, Outfit } from '../types';
import { MOOD_LABELS } from '../types';

function formatDay(day: string): string {
  return new Date(day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function TodayPage({ onAddItems }: { onAddItems: () => void }) {
  const [day, setDay] = useState<string>();
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string>();

  const plan = useLiveQuery(() => (day ? db.plans.get(day) : undefined), [day]);
  const items = useLiveQuery(() => db.items.toArray(), []);
  const settings = useLiveQuery(() => getSettings(), []);
  const actions = useLiveQuery(
    async () => {
      if (!day) return new Map<string, HistoryAction>();
      const rows = await db.history.where('day').equals(day).filter((h) => h.action !== 'suggested').sortBy('at');
      return new Map(rows.map((h) => [`${h.mood}:${outfitKey(h.itemIds)}`, h.action]));
    },
    [day],
  );
  const itemsById = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);

  const load = useCallback(async (force = false) => {
    setError(undefined);
    try {
      const p = await ensureTodayPlan(force);
      setDay(p.day);
      setAiBusy(true);
      await upgradeWithAi(p.day, force);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  }, []);

  // Build today's plan on open, and again when the app comes back after the reset hour.
  useEffect(() => {
    void load();
    const onVisible = async () => {
      if (document.visibilityState !== 'visible') return;
      if ((await currentDay()) !== day) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, day]);

  if (items && items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <p className="text-5xl">👔👖👟</p>
        <h1 className="text-2xl font-bold">Your wardrobe is empty</h1>
        <p className="text-gray-500">Photograph your tops, bottoms, shoes, jackets and watches, one at a time.</p>
        <button onClick={onAddItems} className="h-12 rounded-full bg-gray-900 px-6 font-semibold text-white">
          Add your first item
        </button>
      </div>
    );
  }

  const w = plan?.weather;
  const act = (mood: Mood, o: Outfit, a: HistoryAction) => day && recordAction(day, mood, o, a);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-sm text-gray-500">{day ? formatDay(day) : ' '}</p>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Today’s outfits</h1>
          <button
            onClick={() => void load(true)}
            disabled={aiBusy}
            className="h-9 rounded-full bg-gray-100 px-3 text-sm text-gray-700 disabled:opacity-50"
          >
            ↻ New day
          </button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {w && (
            <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-800">
              {w.summary} · {w.tMin}–{w.tMax}°C{w.rainChance >= 30 ? ` · ☔ ${w.rainChance}%` : ''}
            </span>
          )}
          {aiBusy && <span className="animate-pulse rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">✨ Stylist is thinking…</span>}
          {!aiBusy && plan && settings && !aiEnabled(settings) && (
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-600">Local picks · add AI in Settings</span>
          )}
          {!aiBusy && plan?.aiError && (
            <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">AI unavailable, showing local picks</span>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </header>

      {plan &&
        (settings?.moods ?? []).map((mood) => {
          const outfits = plan.moods[mood] ?? [];
          return (
            <section key={mood} className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{MOOD_LABELS[mood]}</h2>
                <button onClick={() => day && regenerateMood(day, mood)} className="h-8 px-2 text-sm text-gray-500">
                  ↻ Shuffle
                </button>
              </div>
              {outfits.length === 0 ? (
                <p className="rounded-xl bg-white p-4 text-sm text-gray-500 ring-1 ring-gray-200">
                  Not enough {MOOD_LABELS[mood].toLowerCase()} items yet. You need at least a top + bottom (or a one-piece) and
                  shoes that fit this mood.
                </p>
              ) : (
                <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
                  {outfits.map((o) => (
                    <OutfitCard
                      key={outfitKey(o.itemIds)}
                      outfit={o}
                      itemsById={itemsById}
                      state={actions?.get(`${mood}:${outfitKey(o.itemIds)}`)}
                      onAction={(a) => act(mood, o, a)}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
    </div>
  );
}
