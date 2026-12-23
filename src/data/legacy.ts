import Dexie from 'dexie';
import type { Item } from '../types';
import { createItem } from './repo';

/**
 * Before accounts existed, WearWise stored items only in this browser
 * (IndexedDB "wearwise"). This uploads them to the signed-in account.
 */
function openLegacy(): Dexie {
  const db = new Dexie('wearwise');
  db.version(1).stores({ items: 'id, category, createdAt', images: 'id', plans: 'day', history: '++id, day, action, at', settings: 'key' });
  return db;
}

export async function legacyItemCount(): Promise<number> {
  if (!(await Dexie.exists('wearwise'))) return 0;
  const db = openLegacy();
  try {
    return await db.table('items').count();
  } finally {
    db.close();
  }
}

export async function importLegacyItems(onProgress?: (done: number, total: number) => void): Promise<number> {
  const db = openLegacy();
  try {
    const items = (await db.table('items').toArray()) as Item[];
    let done = 0;
    for (const it of items) {
      const full = (await db.table('images').get(it.imageId))?.blob as Blob | undefined;
      const thumb = (await db.table('images').get(it.thumbId))?.blob as Blob | undefined;
      if (full && thumb) {
        const { id: _i, imageId: _im, thumbId: _t, createdAt: _c, lastWornAt: _l, ...draft } = it;
        await createItem(draft, { full, thumb });
      }
      onProgress?.(++done, items.length);
    }
    db.close();
    await Dexie.delete('wearwise');
    return done;
  } finally {
    db.close();
  }
}
