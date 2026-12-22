import { useState } from 'react';
import { Chips } from '../components/Chips';
import { ItemForm, type ItemDraft } from '../components/ItemForm';
import { ItemImage } from '../components/ItemImage';
import { useQuery } from '../data/query';
import { deleteItem, listItems, updateItem } from '../data/repo';
import type { Category, Item } from '../types';
import { CATEGORIES } from '../types';

function EditSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const [draft, setDraft] = useState<ItemDraft>(() => {
    const { id: _i, imageId: _im, thumbId: _t, createdAt: _c, lastWornAt: _l, ...rest } = item;
    return rest;
  });

  const [err, setErr] = useState<string>();
  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const save = () => run(() => updateItem(item.id, draft));
  const remove = async () => {
    if (confirm('Delete this item?')) await run(() => deleteItem(item));
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-gray-50">
      <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <button onClick={onClose} className="h-10 text-gray-500">
          Close
        </button>
        <button onClick={() => void save()} className="h-10 rounded-full bg-gray-900 px-5 font-semibold text-white">
          Save
        </button>
      </div>
      <div className="mx-auto w-full max-w-xl flex-1 space-y-5 overflow-y-auto px-4 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {err && <p className="text-sm text-red-600">{err}</p>}
        <ItemImage imageId={item.imageId} className="max-h-72 w-full rounded-2xl" />
        <ItemForm value={draft} onChange={setDraft} />
        <button onClick={() => void remove()} className="h-12 w-full rounded-full border border-red-300 text-red-600">
          Delete item
        </button>
      </div>
    </div>
  );
}

export default function WardrobePage({ onAdd }: { onAdd: () => void }) {
  const { data: items } = useQuery('items', listItems);
  const [filter, setFilter] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Item>();

  const present = CATEGORIES.filter((c) => items?.some((i) => i.category === c));
  const shown = (items ?? []).filter((i) => !filter.length || filter.includes(i.category));
  const labels = Object.fromEntries(present.map((c) => [c, `${c} · ${items?.filter((i) => i.category === c).length}`]));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Wardrobe</h1>
        <span className="text-sm text-gray-500">{items?.length ?? 0} items</span>
      </div>
      {present.length > 1 && <Chips options={present} value={filter} onChange={setFilter} labels={labels} />}
      {items?.length === 0 && (
        <button onClick={onAdd} className="h-12 w-full rounded-full bg-gray-900 font-semibold text-white">
          Add your first item
        </button>
      )}
      <div className="grid grid-cols-3 gap-2">
        {shown.map((i) => (
          <button key={i.id} onClick={() => setEditing(i)} className="relative text-left">
            <ItemImage imageId={i.thumbId} className="aspect-square w-full rounded-xl" />
            <span className="mt-1 block truncate text-xs capitalize text-gray-600">{i.subcategory || i.category}</span>
          </button>
        ))}
      </div>
      {editing && <EditSheet item={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}
