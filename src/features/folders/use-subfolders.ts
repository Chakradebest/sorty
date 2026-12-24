import { useEffect, useState } from 'react';
import { api, onFolderSize } from '@/ipc/client';
import type { SortBy } from '@/ipc/generated/SortBy';
import type { Subfolder } from '@/ipc/generated/Subfolder';

export interface FolderSize {
  readonly bytes: number;
  readonly files: number;
  /** False if something in it couldn't be read, so there may be more. */
  readonly complete: boolean;
}

export interface SizedFolder extends Subfolder {
  /** Everything in it on the disk. Undefined until it has been measured. */
  readonly size: FolderSize | undefined;
}

/** Sizes from last time are shown at once and corrected a moment later. */
const measured = new Map<string, FolderSize>();
const nameOf = (folderId: number, key: string) => `${folderId} ${key}`;

/**
 * The folders inside a place, and their sizes as they become known. Undefined until
 * they are listed, or without a folder to look in.
 */
export function useSubfolders(
  folderId: number | null,
  within: string,
  revision: number,
): readonly SizedFolder[] | undefined {
  const here = folderId === null ? null : nameOf(folderId, within);
  const [listed, setListed] = useState<{ here: string; folders: readonly Subfolder[] }>();
  const [, setMeasurements] = useState(0);

  useEffect(() => {
    if (folderId === null) return;
    return onFolderSize(({ folderId: from, key, ...size }) => {
      measured.set(nameOf(from, key), size);
      setMeasurements((count) => count + 1);
    });
  }, [folderId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a revision means the folders may have changed.
  useEffect(() => {
    if (folderId === null || here === null) return;
    let current = true;
    void (async () => {
      // Without its drive there is nothing to list. The screen says so elsewhere.
      const folders = await api.subfolders(folderId, within).catch(() => []);
      if (!current) return;
      setListed({ here, folders: folders ?? [] });
      if (folders?.length) await api.measureFolders(folderId, within).catch(() => {});
    })();
    return () => {
      current = false;
      void api.stopMeasuring();
    };
  }, [folderId, within, here, revision]);

  // The folders of another place would open the wrong one.
  if (folderId === null || listed?.here !== here) return undefined;
  return listed.folders.map((folder) => ({
    ...folder,
    size: measured.get(nameOf(folderId, folder.key)),
  }));
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** In the order chosen for files, as far as folders have what it goes by. */
export function sortFolders<Item extends SizedFolder>(
  folders: readonly Item[],
  sort: SortBy,
  descending: boolean,
): readonly Item[] {
  const name = (a: Item, b: Item) => byName.compare(a.name, b.name);
  const back = descending ? -1 : 1;
  // Rows would jump around if they were sorted by sizes that are still arriving.
  const isMeasured = folders.every(({ size }) => size !== undefined);
  return [...folders].sort((a, b) => {
    if (sort === 'size' && isMeasured) {
      return ((a.size?.bytes ?? 0) - (b.size?.bytes ?? 0)) * back || name(a, b);
    }
    if (sort === 'modified' || sort === 'created') {
      return (a.modifiedAt - b.modifiedAt) * back || name(a, b);
    }
    return sort === 'name' ? name(a, b) * back : name(a, b);
  });
}
