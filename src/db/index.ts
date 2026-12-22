import Dexie, { type EntityTable } from 'dexie';
import type { DailyPlan, HistoryEntry, ImageBlob, Item, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';

interface SettingsRow extends Settings {
  key: 'settings';
}

class WearWiseDB extends Dexie {
  items!: EntityTable<Item, 'id'>;
  images!: EntityTable<ImageBlob, 'id'>;
  plans!: EntityTable<DailyPlan, 'day'>;
  history!: EntityTable<HistoryEntry, 'id'>;
  settings!: EntityTable<SettingsRow, 'key'>;

  constructor() {
    super('wearwise');
    // Never edit an existing version: add a new version() with a migration.
    this.version(1).stores({
      items: 'id, category, createdAt',
      images: 'id',
      plans: 'day',
      history: '++id, day, action, at',
      settings: 'key',
    });
  }
}

export const db = new WearWiseDB();

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('settings');
  return { ...DEFAULT_SETTINGS, ...(row ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const current = await getSettings();
  await db.settings.put({ ...current, ...patch, key: 'settings' });
}

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
}

/** Ask the browser not to evict our data (important on iOS). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
