import type { FileGroup } from '@/ipc/generated/FileGroup';
import type { GroupBy } from '@/ipc/generated/GroupBy';

/** In the order of KINDS in crates/sorty-core/src/grouping.rs. */
const kinds = [
  'Pictures',
  'Videos',
  'Music and sound',
  'Documents',
  'Archives',
  'Programs and shortcuts',
  'Code and data',
  'Everything else',
];
/** In the order of SIZES in crates/sorty-core/src/grouping.rs. */
const sizes = ['Over 1 GB', '100 MB to 1 GB', '10 to 100 MB', '1 to 10 MB', 'Under 1 MB'];
const statuses = ['Not decided yet', 'Later', 'Kept'];

export interface Period {
  readonly label: string;
  /** Milliseconds since 1970. */
  readonly start: number;
}

/** What people call recent times, latest first. Each ends where the one before began. */
export function periodsOf(now: Date): readonly Period[] {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  // Weeks begin on Monday, as in most of the world.
  const monday = day - ((now.getDay() + 6) % 7);
  const at = (...date: [number, number, number]) => new Date(...date).getTime();
  const all: Period[] = [
    { label: 'Today', start: at(year, month, day) },
    { label: 'Yesterday', start: at(year, month, day - 1) },
    { label: 'Earlier this week', start: at(year, month, monday) },
    { label: 'Last week', start: at(year, month, monday - 7) },
    { label: 'Earlier this month', start: at(year, month, 1) },
    { label: 'Last month', start: at(year, month - 1, 1) },
    { label: 'Earlier this year', start: at(year, 0, 1) },
    { label: 'Last year', start: at(year - 1, 0, 1) },
  ];
  // On a Monday, for example, nothing is left of "earlier this week".
  let last = Number.POSITIVE_INFINITY;
  return all.filter(({ start }) => {
    if (start >= last) return false;
    last = start;
    return true;
  });
}

/** What stands above a group. */
export function groupLabel(
  by: GroupBy,
  { key, folder }: Pick<FileGroup, 'key' | 'folder'>,
  { periods, here }: { periods: readonly Period[]; here: string },
): string {
  const place = Number(key);
  switch (by) {
    case 'kind':
      return kinds[place] ?? '';
    case 'size':
      return sizes[place] ?? '';
    case 'status':
      return statuses[place] ?? '';
    case 'date':
      return periods[place]?.label ?? 'Older';
    case 'type':
      return key === '' ? 'No extension' : `.${key}`;
    case 'name':
      if (key === '0') return '0–9';
      return key === '#' ? 'Other characters' : key;
    case 'folder':
      return folder || here;
    case 'none':
      return '';
  }
}
