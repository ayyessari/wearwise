import { colorName } from '../engine/color';
import type { AiOutfit } from '../engine/validate';
import type { Category, HistoryEntry, Item, Mood, Pattern, Season, Settings, Weather } from '../types';
import { toAiImage } from '../vision/image';

export function aiEnabled(s: Settings): boolean {
  return !!s.workerUrl && !!s.appSecret;
}

async function call<T>(s: Settings, path: string, body: unknown, timeoutMs: number): Promise<T> {
  const res = await fetch(s.workerUrl.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-App-Secret': s.appSecret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(`AI request failed (${res.status}) ${msg.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export interface TagResult {
  category: Category;
  subcategory: string;
  pattern: Pattern;
  material: string;
  formality: number;
  warmth: number;
  seasons: Season[];
  moods: Mood[];
}

export async function tagPhoto(s: Settings, photo: Blob): Promise<TagResult> {
  const image = await toAiImage(photo);
  return call<TagResult>(s, '/tag', { image, mediaType: 'image/jpeg' }, 45_000);
}

export interface DailyRequest {
  day: string;
  season: Season;
  weather?: Weather;
  moods: Mood[];
  perMood: number;
  items: {
    id: string;
    category: Category;
    name?: string;
    colors: string[];
    pattern: Pattern;
    material?: string;
    formality: number;
    warmth: number;
    seasons: Season[];
    moods: Mood[];
  }[];
  recent: { day: string; mood: Mood; action: string; itemIds: string[] }[];
}

/** Compact, text-only description of the wardrobe: photos never leave for this call. */
export function buildDailyRequest(
  items: Item[],
  history: HistoryEntry[],
  day: string,
  season: Season,
  moods: Mood[],
  perMood: number,
  weather?: Weather,
): DailyRequest {
  return {
    day,
    season,
    weather,
    moods,
    perMood,
    items: items.map((i) => ({
      id: i.id,
      category: i.category,
      name: i.subcategory,
      colors: i.colors.map(colorName),
      pattern: i.pattern,
      material: i.material,
      formality: i.formality,
      warmth: i.warmth,
      seasons: i.seasons,
      moods: i.moods,
    })),
    recent: history
      .filter((h) => h.action !== 'suggested' || h.day !== day)
      .slice(-120)
      .map((h) => ({ day: h.day, mood: h.mood, action: h.action, itemIds: h.itemIds })),
  };
}

export async function fetchDailyOutfits(s: Settings, req: DailyRequest): Promise<AiOutfit[]> {
  const res = await call<{ outfits: AiOutfit[] }>(s, '/daily', req, 90_000);
  return res.outfits ?? [];
}
