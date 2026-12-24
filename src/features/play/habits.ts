import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { recall, remember } from '@/lib/memory';

/**
 * Remembers where each kind of file goes, to point out the likely folder. Just
 * counting, on this PC only.
 */
const STORAGE_KEY = 'sorty.habits';
/** One time is chance. */
const ENOUGH = 2;
/** Share of a kind's files that must have gone to the same folder. */
const CLEAR = 0.6;
/** Newer choices count more, so a changed habit catches on. */
const FADE = 0.9;

type Habits = Record<string, Record<string, number>>;

function load(): Habits {
  try {
    const saved: unknown = JSON.parse(recall(STORAGE_KEY) ?? '{}');
    return typeof saved === 'object' && saved !== null ? (saved as Habits) : {};
  } catch {
    return {};
  }
}

const kindOf = ({ name }: Pick<ReviewFile, 'name'>) =>
  /\.([^.]{1,12})$/.exec(name)?.[1]?.toLowerCase() ?? '';

export function learn(file: Pick<ReviewFile, 'name'>, destination: number): void {
  const habits = load();
  const kind = kindOf(file);
  const known = Object.entries(habits[kind] ?? {}).map(([id, count]) => [id, count * FADE]);
  const counts: Record<string, number> = Object.fromEntries(known);
  counts[destination] = (counts[destination] ?? 0) + 1;
  remember(STORAGE_KEY, JSON.stringify({ ...habits, [kind]: counts }));
}

/** The folder this file most likely belongs in, or null if there's no clear habit. */
export function suggest(
  file: Pick<ReviewFile, 'name'>,
  destinations: readonly { id: number }[],
): number | null {
  const counts = Object.entries(load()[kindOf(file)] ?? {});
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  const [id, count] = counts.sort(([, a], [, b]) => b - a)[0] ?? [];
  // Fading makes two times slightly less than two.
  if (id === undefined || count === undefined || count < ENOUGH * FADE) return null;
  if (count / total < CLEAR) return null;
  return destinations.find((known) => known.id === Number(id))?.id ?? null;
}
