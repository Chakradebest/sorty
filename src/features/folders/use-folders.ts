import { useCallback, useEffect, useState } from 'react';
import { api, onScan } from '@/ipc/client';
import type { Folder } from '@/ipc/generated/Folder';

export interface FoldersState {
  readonly list: readonly Folder[];
  /** Files found so far, for each folder being scanned. */
  readonly scans: ReadonlyMap<number, number>;
  /** False until the first answer, so an empty list isn't shown too early. */
  readonly loaded: boolean;
  /** Goes up whenever a scan finds something or ends. */
  readonly revision: number;
  readonly reload: () => Promise<void>;
}

/** Matches the batch size in crates/sorty-core/src/index.rs. */
const FIRST_BATCH = 500;

export function useFolders(): FoldersState {
  const [list, setList] = useState<readonly Folder[]>([]);
  const [scans, setScans] = useState<ReadonlyMap<number, number>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);

  const reload = useCallback(async () => {
    setList(await api.listFolders());
    setLoaded(true);
  }, []);

  useEffect(() => {
    const stop = onScan(({ folderId, files, running }) => {
      const update = () =>
        setScans((current) => {
          const next = new Map(current);
          if (running) next.set(folderId, files);
          else next.delete(folderId);
          return next;
        });
      // Load the result first, so the count doesn't jump back in between.
      if (running) {
        update();
        // The first batch is worth showing at once; later ones can wait.
        if (files === FIRST_BATCH) setRevision((current) => current + 1);
      } else {
        void reload().finally(() => {
          update();
          setRevision((current) => current + 1);
        });
      }
    });
    void reload();
    return stop;
  }, [reload]);

  return { list, scans, loaded, revision, reload };
}
