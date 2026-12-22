export const CATEGORIES = [
  'top',
  'bottom',
  'one-piece',
  'outerwear',
  'shoes',
  'watch',
  'belt',
  'bag',
  'hat',
  'glasses',
  'jewelry',
  'scarf',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categories that form the core of an outfit (one of each at most). */
export const CORE_CATEGORIES: readonly Category[] = ['top', 'bottom', 'one-piece', 'outerwear', 'shoes'];
export const ACCESSORY_CATEGORIES: readonly Category[] = ['watch', 'belt', 'bag', 'hat', 'glasses', 'jewelry', 'scarf'];

export const MOODS = ['classy', 'casual', 'sport', 'work', 'night-out'] as const;
export type Mood = (typeof MOODS)[number];

export const MOOD_LABELS: Record<Mood, string> = {
  classy: 'Classy',
  casual: 'Casual',
  sport: 'Sport',
  work: 'Work',
  'night-out': 'Night out',
};

export const PATTERNS = ['solid', 'stripe', 'check', 'print', 'other'] as const;
export type Pattern = (typeof PATTERNS)[number];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export type Level = 1 | 2 | 3 | 4 | 5;

export interface Item {
  id: string;
  category: Category;
  subcategory?: string;
  /** Hex colors, dominant first. */
  colors: string[];
  pattern: Pattern;
  material?: string;
  /** 1 = gym, 5 = black tie. */
  formality: Level;
  /** 1 = very light, 5 = very warm. */
  warmth: Level;
  seasons: Season[];
  moods: Mood[];
  /** Storage path of the full photo (<user id>/<item id>.jpg). */
  imageId: string;
  /** Storage path of the thumbnail. */
  thumbId: string;
  lastWornAt?: number;
  createdAt: number;
}

export interface Weather {
  tMin: number;
  tMax: number;
  rainChance: number;
  summary: string;
}

export interface Outfit {
  itemIds: string[];
  note?: string;
  score?: number;
  source: 'ai' | 'local';
}

export interface DailyPlan {
  /** Day key (YYYY-MM-DD), where a day starts at the reset hour. */
  day: string;
  createdAt: number;
  weather?: Weather;
  source: 'ai' | 'local' | 'mixed';
  aiAttempted: boolean;
  aiError?: string;
  /** Wardrobe size when the plan was built (lets the app refresh when items are added). */
  itemCount?: number;
  moods: Record<Mood, Outfit[]>;
}

export type HistoryAction = 'suggested' | 'worn' | 'liked' | 'skipped';

export interface HistoryEntry {
  id?: number;
  day: string;
  mood: Mood;
  itemIds: string[];
  action: HistoryAction;
  at: number;
}

export interface Settings {
  resetHour: number;
  outfitsPerMood: number;
  moods: Mood[];
}

export const DEFAULT_SETTINGS: Settings = {
  resetHour: 6,
  outfitsPerMood: 3,
  moods: ['classy', 'casual', 'sport', 'work'],
};
