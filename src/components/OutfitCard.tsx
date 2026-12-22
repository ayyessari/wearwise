import type { Category, HistoryAction, Item, Outfit } from '../types';
import { ItemImage } from './ItemImage';

const ORDER: Category[] = ['outerwear', 'top', 'one-piece', 'bottom', 'shoes', 'watch', 'belt', 'bag', 'hat', 'glasses', 'scarf', 'jewelry'];

interface Props {
  outfit: Outfit;
  itemsById: Map<string, Item>;
  state?: HistoryAction;
  onAction: (a: HistoryAction) => void;
}

export function OutfitCard({ outfit, itemsById, state, onAction }: Props) {
  const items = outfit.itemIds
    .map((id) => itemsById.get(id))
    .filter((i): i is Item => !!i)
    .sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
  if (!items.length) return null;

  return (
    <article
      className={`w-[78vw] max-w-xs shrink-0 snap-center rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-200 ${
        state === 'skipped' ? 'opacity-50' : ''
      } ${state === 'worn' ? 'ring-2 ring-emerald-500' : ''}`}
    >
      <div className="grid grid-cols-2 gap-2">
        {items.map((i) => (
          <div key={i.id} className="relative">
            <ItemImage imageId={i.thumbId} alt={i.subcategory ?? i.category} className="aspect-square w-full rounded-xl" />
            <span className="absolute bottom-1 left-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] capitalize text-white">
              {i.subcategory || i.category}
            </span>
          </div>
        ))}
      </div>
      {outfit.note && <p className="mt-3 text-sm leading-snug text-gray-700">{outfit.note}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-400">{outfit.source === 'ai' ? '✨ AI stylist' : 'Local pick'}</span>
        <div className="flex gap-1.5">
          <button aria-label="Skip" onClick={() => onAction('skipped')} className="h-10 w-10 rounded-full bg-gray-100 text-lg">
            👎
          </button>
          <button
            aria-label="Like"
            onClick={() => onAction('liked')}
            className={`h-10 w-10 rounded-full text-lg ${state === 'liked' ? 'bg-amber-100' : 'bg-gray-100'}`}
          >
            👍
          </button>
          <button
            onClick={() => onAction('worn')}
            className={`h-10 rounded-full px-4 text-sm font-semibold ${
              state === 'worn' ? 'bg-emerald-600 text-white' : 'bg-gray-900 text-white'
            }`}
          >
            {state === 'worn' ? 'Wearing ✓' : 'Wear'}
          </button>
        </div>
      </div>
    </article>
  );
}
