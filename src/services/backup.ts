import { db } from '../db';
import type { HistoryEntry, Item } from '../types';

interface Backup {
  app: 'wearwise';
  version: 1;
  exportedAt: string;
  items: Item[];
  history: HistoryEntry[];
  images: { id: string; type: string; data: string }[];
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Everything except API settings (the shared secret is never exported). */
export async function exportBackup(): Promise<Blob> {
  const images = await db.images.toArray();
  const backup: Backup = {
    app: 'wearwise',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: await db.items.toArray(),
    history: (await db.history.toArray()).map(({ id: _id, ...h }) => h),
    images: await Promise.all(images.map(async (i) => ({ id: i.id, type: i.blob.type, data: await blobToBase64(i.blob) }))),
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

export async function importBackup(file: File): Promise<number> {
  const backup = JSON.parse(await file.text()) as Backup;
  if (backup.app !== 'wearwise' || !Array.isArray(backup.items)) throw new Error('Not a WearWise backup file');
  await db.transaction('rw', [db.items, db.images, db.history, db.plans], async () => {
    await Promise.all([db.items.clear(), db.images.clear(), db.history.clear(), db.plans.clear()]);
    await db.images.bulkPut(backup.images.map((i) => ({ id: i.id, blob: base64ToBlob(i.data, i.type) })));
    await db.items.bulkPut(backup.items);
    await db.history.bulkAdd(backup.history);
  });
  return backup.items.length;
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
