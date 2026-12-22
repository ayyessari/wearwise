import type { DailyPlan, HistoryEntry, Item, Level, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { putCachedImage, removeCachedImages } from './imageCache';
import { invalidate } from './query';
import { BUCKET, currentUserId, supabase } from './supabase';

export type ItemDraft = Omit<Item, 'id' | 'imageId' | 'thumbId' | 'createdAt' | 'lastWornAt'>;

interface ItemRow {
  id: string;
  category: Item['category'];
  subcategory: string | null;
  colors: string[];
  pattern: Item['pattern'];
  material: string | null;
  formality: number;
  warmth: number;
  seasons: Item['seasons'];
  moods: Item['moods'];
  image_path: string;
  thumb_path: string;
  last_worn_at: string | null;
  created_at: string;
}

interface HistoryRow {
  day: string;
  mood: HistoryEntry['mood'];
  item_ids: string[];
  action: HistoryEntry['action'];
  at: string;
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const toItem = (r: ItemRow): Item => ({
  id: r.id,
  category: r.category,
  subcategory: r.subcategory ?? undefined,
  colors: r.colors,
  pattern: r.pattern,
  material: r.material ?? undefined,
  formality: r.formality as Level,
  warmth: r.warmth as Level,
  seasons: r.seasons,
  moods: r.moods,
  imageId: r.image_path,
  thumbId: r.thumb_path,
  lastWornAt: r.last_worn_at ? Date.parse(r.last_worn_at) : undefined,
  createdAt: Date.parse(r.created_at),
});

const draftColumns = (d: Partial<ItemDraft>) => ({
  category: d.category,
  subcategory: d.subcategory || null,
  colors: d.colors,
  pattern: d.pattern,
  material: d.material || null,
  formality: d.formality,
  warmth: d.warmth,
  seasons: d.seasons,
  moods: d.moods,
});

// ---------- Items ----------

export async function listItems(): Promise<Item[]> {
  const rows = check(await supabase.from('items').select('*').order('created_at', { ascending: false }));
  return (rows as ItemRow[]).map(toItem);
}

/** Upload both photos to the user's private folder, then create the item. */
export async function createItem(draft: ItemDraft, photo: { full: Blob; thumb: Blob }): Promise<Item> {
  const uid = await currentUserId();
  const id = crypto.randomUUID();
  const imagePath = `${uid}/${id}.jpg`;
  const thumbPath = `${uid}/${id}_thumb.jpg`;
  const storage = supabase.storage.from(BUCKET);

  for (const [path, blob] of [
    [imagePath, photo.full],
    [thumbPath, photo.thumb],
  ] as const) {
    const { error } = await storage.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) {
      await storage.remove([imagePath, thumbPath]);
      throw new Error(`Photo upload failed: ${error.message}`);
    }
  }

  const res = await supabase
    .from('items')
    .insert({ id, ...draftColumns(draft), image_path: imagePath, thumb_path: thumbPath })
    .select()
    .single();
  if (res.error) {
    await storage.remove([imagePath, thumbPath]);
    throw new Error(res.error.message);
  }
  await putCachedImage(imagePath, photo.full);
  await putCachedImage(thumbPath, photo.thumb);
  invalidate('items');
  return toItem(res.data as ItemRow);
}

export async function updateItem(id: string, draft: ItemDraft): Promise<void> {
  check(await supabase.from('items').update(draftColumns(draft)).eq('id', id));
  invalidate('items');
}

export async function deleteItem(item: Item): Promise<void> {
  check(await supabase.from('items').delete().eq('id', item.id));
  await supabase.storage.from(BUCKET).remove([item.imageId, item.thumbId]);
  await removeCachedImages([item.imageId, item.thumbId]);
  invalidate('items');
}

export async function markWorn(ids: string[]): Promise<void> {
  check(await supabase.from('items').update({ last_worn_at: new Date().toISOString() }).in('id', ids));
  invalidate('items');
}

// ---------- History ----------

export async function listHistory(sinceMs: number): Promise<HistoryEntry[]> {
  const rows = check(
    await supabase
      .from('history')
      .select('day, mood, item_ids, action, at')
      .gte('at', new Date(sinceMs).toISOString())
      .order('at', { ascending: true })
      .limit(2000),
  );
  return (rows as HistoryRow[]).map((r) => ({ day: r.day, mood: r.mood, itemIds: r.item_ids, action: r.action, at: Date.parse(r.at) }));
}

export async function addHistory(entries: Omit<HistoryEntry, 'id' | 'at'>[]): Promise<void> {
  if (!entries.length) return;
  check(await supabase.from('history').insert(entries.map((e) => ({ day: e.day, mood: e.mood, item_ids: e.itemIds, action: e.action }))));
  invalidate('actions');
}

export async function deleteSuggestions(day: string, mood?: string): Promise<void> {
  let q = supabase.from('history').delete().eq('day', day).eq('action', 'suggested');
  if (mood) q = q.eq('mood', mood);
  check(await q);
}

export async function listDayActions(day: string): Promise<HistoryEntry[]> {
  const rows = check(await supabase.from('history').select('day, mood, item_ids, action, at').eq('day', day).neq('action', 'suggested').order('at'));
  return (rows as HistoryRow[]).map((r) => ({ day: r.day, mood: r.mood, itemIds: r.item_ids, action: r.action, at: Date.parse(r.at) }));
}

// ---------- Plans ----------

export async function getPlan(day: string): Promise<DailyPlan | undefined> {
  const row = check(await supabase.from('plans').select('data').eq('day', day).maybeSingle());
  return (row?.data as DailyPlan | undefined) ?? undefined;
}

export async function putPlan(plan: DailyPlan): Promise<void> {
  const uid = await currentUserId();
  check(await supabase.from('plans').upsert({ user_id: uid, day: plan.day, data: plan }));
  invalidate(`plan:${plan.day}`);
}

export async function deletePlansBefore(day: string): Promise<void> {
  check(await supabase.from('plans').delete().lt('day', day));
}

export async function deleteAllPlans(): Promise<void> {
  const uid = await currentUserId();
  check(await supabase.from('plans').delete().eq('user_id', uid));
  invalidate('plan:');
}

// ---------- Settings ----------

export async function getSettings(): Promise<Settings> {
  const row = check(await supabase.from('settings').select('data').maybeSingle());
  return { ...DEFAULT_SETTINGS, ...((row?.data as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings): Promise<void> {
  const uid = await currentUserId();
  check(await supabase.from('settings').upsert({ user_id: uid, data: s }));
  invalidate('settings');
}

// ---------- Account data ----------

/** Delete every row and photo that belongs to the signed-in user. */
export async function deleteAllMyData(): Promise<void> {
  const uid = await currentUserId();
  const storage = supabase.storage.from(BUCKET);
  for (;;) {
    const { data, error } = await storage.list(uid, { limit: 1000 });
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    const { error: rmError } = await storage.remove(data.map((f) => `${uid}/${f.name}`));
    if (rmError) throw new Error(rmError.message);
  }
  for (const table of ['history', 'plans', 'items', 'settings'] as const) {
    check(await supabase.from(table).delete().eq('user_id', uid));
  }
  invalidate();
}
