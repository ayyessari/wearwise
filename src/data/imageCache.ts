import Dexie, { type EntityTable } from 'dexie';
import { BUCKET, supabase } from './supabase';

/** Local cache of downloaded photos, so they load instantly and work offline. */
class ImageCache extends Dexie {
  images!: EntityTable<{ path: string; blob: Blob }, 'path'>;
  constructor() {
    super('wearwise-cache');
    this.version(1).stores({ images: 'path' });
  }
}
const cacheDb = new ImageCache();
const inFlight = new Map<string, Promise<Blob>>();

export async function getImage(path: string): Promise<Blob> {
  const hit = await cacheDb.images.get(path);
  if (hit) return hit.blob;
  let p = inFlight.get(path);
  if (!p) {
    p = (async () => {
      const { data, error } = await supabase.storage.from(BUCKET).download(path);
      if (error || !data) throw error ?? new Error('Download failed');
      await cacheDb.images.put({ path, blob: data });
      return data;
    })().finally(() => inFlight.delete(path));
    inFlight.set(path, p);
  }
  return p;
}

export async function putCachedImage(path: string, blob: Blob): Promise<void> {
  await cacheDb.images.put({ path, blob });
}

export async function removeCachedImages(paths: string[]): Promise<void> {
  await cacheDb.images.bulkDelete(paths);
}

export async function clearImageCache(): Promise<void> {
  await cacheDb.images.clear();
}
