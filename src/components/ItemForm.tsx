import type { Item, Level } from '../types';
import { CATEGORIES, MOOD_LABELS, MOODS, PATTERNS, SEASONS } from '../types';
import { Chips, Field } from './Chips';

export type ItemDraft = Omit<Item, 'id' | 'imageId' | 'thumbId' | 'createdAt' | 'lastWornAt'>;

export const EMPTY_DRAFT: ItemDraft = {
  category: 'top',
  subcategory: '',
  colors: [],
  pattern: 'solid',
  material: '',
  formality: 3,
  warmth: 3,
  seasons: [],
  moods: [],
};

const FORMALITY = ['Gym', 'Relaxed', 'Smart casual', 'Smart', 'Formal'];
const WARMTH = ['Very light', 'Light', 'Medium', 'Warm', 'Very warm'];

function LevelPicker({ value, onChange, labels }: { value: Level; onChange: (v: Level) => void; labels: string[] }) {
  return (
    <div>
      <div className="grid grid-cols-5 gap-1">
        {labels.map((_, i) => (
          <button
            type="button"
            key={i}
            onClick={() => onChange((i + 1) as Level)}
            className={`h-9 rounded-lg text-sm ${value === i + 1 ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-gray-500">{labels[value - 1]}</p>
    </div>
  );
}

export function ItemForm({ value, onChange }: { value: ItemDraft; onChange: (v: ItemDraft) => void }) {
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => onChange({ ...value, [k]: v });

  return (
    <div className="space-y-5">
      <Field label="Category">
        <Chips options={CATEGORIES} value={[value.category]} onChange={([c]) => c && set('category', c)} single />
      </Field>

      <Field label="Name">
        <input
          className="h-11 w-full rounded-xl border border-gray-300 px-3"
          placeholder="e.g. white oxford shirt"
          value={value.subcategory ?? ''}
          onChange={(e) => set('subcategory', e.target.value)}
        />
      </Field>

      <Field label="Colors">
        <div className="flex flex-wrap items-center gap-2">
          {value.colors.map((c, i) => (
            <span key={i} className="relative">
              <input
                type="color"
                value={c}
                onChange={(e) => set('colors', value.colors.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-10 w-10 cursor-pointer rounded-full border border-gray-300"
              />
              <button
                type="button"
                aria-label="Remove color"
                onClick={() => set('colors', value.colors.filter((_, j) => j !== i))}
                className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-gray-900 text-xs leading-5 text-white"
              >
                ×
              </button>
            </span>
          ))}
          {value.colors.length < 3 && (
            <button
              type="button"
              onClick={() => set('colors', [...value.colors, '#808080'])}
              className="h-10 rounded-full border border-dashed border-gray-400 px-3 text-sm text-gray-500"
            >
              + color
            </button>
          )}
        </div>
      </Field>

      <Field label="Pattern">
        <Chips options={PATTERNS} value={[value.pattern]} onChange={([p]) => p && set('pattern', p)} single />
      </Field>

      <Field label="Material">
        <input
          className="h-11 w-full rounded-xl border border-gray-300 px-3"
          placeholder="e.g. cotton, wool, leather"
          value={value.material ?? ''}
          onChange={(e) => set('material', e.target.value)}
        />
      </Field>

      <Field label="Formality">
        <LevelPicker value={value.formality} onChange={(v) => set('formality', v)} labels={FORMALITY} />
      </Field>

      <Field label="Warmth">
        <LevelPicker value={value.warmth} onChange={(v) => set('warmth', v)} labels={WARMTH} />
      </Field>

      <Field label="Seasons (none = all year)">
        <Chips options={SEASONS} value={value.seasons} onChange={(v) => set('seasons', v)} />
      </Field>

      <Field label="Moods (none = based on formality)">
        <Chips options={MOODS} value={value.moods} onChange={(v) => set('moods', v)} labels={MOOD_LABELS} />
      </Field>
    </div>
  );
}
