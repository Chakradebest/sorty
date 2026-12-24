import type { DuplicateGroup } from '@/ipc/generated/DuplicateGroup';

export type DuplicateOrder = 'space' | 'copies' | 'newest' | 'name';

export const duplicateOrders: readonly { value: DuplicateOrder; label: string }[] = [
  { value: 'space', label: 'Most space' },
  { value: 'copies', label: 'Most copies' },
  { value: 'newest', label: 'Newest first' },
  { value: 'name', label: 'Name' },
];

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const newest = ({ files }: DuplicateGroup) => Math.max(...files.map((file) => file.modifiedAt));

/** They arrive with those that waste the most space first. */
export function sortGroups(
  groups: readonly DuplicateGroup[],
  order: DuplicateOrder,
): readonly DuplicateGroup[] {
  if (order === 'space') return groups;
  return [...groups].sort((a, b) => {
    if (order === 'copies') return b.files.length - a.files.length;
    if (order === 'newest') return newest(b) - newest(a);
    return byName.compare(a.files[0]?.name ?? '', b.files[0]?.name ?? '');
  });
}
