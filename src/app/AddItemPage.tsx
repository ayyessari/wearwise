import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { EMPTY_DRAFT, ItemForm, type ItemDraft } from '../components/ItemForm';
import { useBlobUrl } from '../components/ItemImage';
import { db, getSettings, newId } from '../db';
import { aiEnabled, tagPhoto } from '../services/ai';
import type { Level } from '../types';
import { processPhoto, type ProcessedPhoto } from '../vision/image';

const clampLevel = (n: number): Level => Math.min(5, Math.max(1, Math.round(n))) as Level;

export default function AddItemPage() {
  const settings = useLiveQuery(() => getSettings(), []);
  const [photo, setPhoto] = useState<ProcessedPhoto>();
  const [draft, setDraft] = useState<ItemDraft>(EMPTY_DRAFT);
  const [status, setStatus] = useState<string>();
  const [saved, setSaved] = useState(0);
  const preview = useBlobUrl(photo?.full);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setStatus('Processing photo…');
    try {
      const p = await processPhoto(file);
      setPhoto(p);
      setDraft({ ...EMPTY_DRAFT, colors: p.colors });
      if (settings && aiEnabled(settings)) {
        setStatus('✨ Recognising item…');
        try {
          const t = await tagPhoto(settings, p.full);
          setDraft({
            ...EMPTY_DRAFT,
            colors: p.colors,
            category: t.category,
            subcategory: t.subcategory,
            pattern: t.pattern,
            material: t.material,
            formality: clampLevel(t.formality),
            warmth: clampLevel(t.warmth),
            seasons: t.seasons,
            moods: t.moods,
          });
          setStatus('Check the details, then save.');
        } catch {
          setStatus('AI tagging failed. Fill in the details below.');
        }
      } else {
        setStatus(undefined);
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not read this photo');
    }
  };

  const save = async () => {
    if (!photo) return;
    const imageId = newId();
    const thumbId = newId();
    await db.transaction('rw', db.images, db.items, async () => {
      await db.images.bulkAdd([
        { id: imageId, blob: photo.full },
        { id: thumbId, blob: photo.thumb },
      ]);
      await db.items.add({ ...draft, id: newId(), imageId, thumbId, createdAt: Date.now() });
    });
    setSaved((n) => n + 1);
    setPhoto(undefined);
    setDraft(EMPTY_DRAFT);
    setStatus('Saved ✓ Add the next item.');
  };

  if (!photo) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Add an item</h1>
        <p className="text-gray-500">
          Lay the item flat or hang it on a plain background, in good light, one item per photo. Tops, bottoms, jackets,
          shoes, watches and accessories (no socks or underwear).
        </p>
        <label className="flex h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-300 bg-white text-gray-700">
          <span className="text-4xl">📷</span>
          <span className="font-semibold">Take a photo</span>
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        <label className="block cursor-pointer text-center text-sm text-gray-600 underline">
          or choose from your library
          <input type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        {status && <p className="text-center text-sm text-gray-600">{status}</p>}
        {saved > 0 && <p className="text-center text-xs text-gray-400">{saved} added this session</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Item details</h1>
        <button onClick={() => setPhoto(undefined)} className="text-sm text-gray-500">
          Cancel
        </button>
      </div>
      {preview && <img src={preview} alt="" className="max-h-72 w-full rounded-2xl bg-white object-contain" />}
      {status && <p className="text-sm text-gray-600">{status}</p>}
      <ItemForm value={draft} onChange={setDraft} />
      <button onClick={() => void save()} className="h-12 w-full rounded-full bg-gray-900 font-semibold text-white">
        Save item
      </button>
    </div>
  );
}
