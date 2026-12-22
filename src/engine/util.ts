/** Deterministic PRNG (mulberry32) so a given day + mood always gives the same picks. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The app's "day" starts at resetHour (default 6 AM): before that, it is still yesterday.
 */
export function dayKey(now: Date = new Date(), resetHour = 6): string {
  const d = new Date(now);
  d.setHours(d.getHours() - resetHour);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00');
  return Math.round(ms / 86_400_000);
}

export function outfitKey(itemIds: string[]): string {
  return [...itemIds].sort().join('|');
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
