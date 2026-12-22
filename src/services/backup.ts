import { getImage } from '../data/imageCache';
import { createItem, listItems } from '../data/repo';
import type { Item } from '../types';

interface Backup {
  app: 'wearwise';
  version: 2;
  exportedAt: string;
  items: (Item & { image: string; thumb: string })[];
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(data: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/jpeg' });
}

/** A portable copy of the signed-in user's wardrobe (items + photos). */
export async function exportBackup(): Promise<Blob> {
  const items = await listItems();
  const backup: Backup = {
    app: 'wearwise',
    version: 2,
    exportedAt: new Date().toISOString(),
    items: await Promise.all(
      items.map(async (i) => ({
        ...i,
        image: await blobToBase64(await getImage(i.imageId)),
        thumb: await blobToBase64(await getImage(i.thumbId)),
      })),
    ),
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

/** Adds the backup's items to the current account (existing items are kept). */
export async function importBackup(file: File, onProgress?: (done: number, total: number) => void): Promise<number> {
  const backup = JSON.parse(await file.text()) as Backup;
  if (backup.app !== 'wearwise' || backup.version !== 2 || !Array.isArray(backup.items)) {
    throw new Error('Not a WearWise backup file');
  }
  let done = 0;
  for (const it of backup.items) {
    const { id: _i, imageId: _im, thumbId: _t, createdAt: _c, lastWornAt: _l, image, thumb, ...draft } = it;
    await createItem(draft, { full: base64ToBlob(image), thumb: base64ToBlob(thumb) });
    onProgress?.(++done, backup.items.length);
  }
  return done;
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
