import type { Folder } from '@/ipc/generated/Folder';
import type { Preferences } from '@/lib/preferences';

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** The folders of the sidebar, in the order chosen in Settings. */
export function inOrder(
  folders: readonly Folder[],
  order: Preferences['folderOrder'],
): readonly Folder[] {
  if (order === 'added') return folders;
  return [...folders].sort((a, b) => {
    if (order === 'size' && a.bytes !== b.bytes) return b.bytes - a.bytes;
    if (order === 'left' && a.pending !== b.pending) return b.pending - a.pending;
    return byName.compare(a.name, b.name);
  });
}
