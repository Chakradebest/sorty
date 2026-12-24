import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/ipc/client';
import type { FileGroup } from '@/ipc/generated/FileGroup';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import type { ListOrder } from '@/ipc/generated/ListOrder';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';

/** Matches PAGE in src-tauri/src/commands.rs. */
const PAGE = 100;

export interface FileList {
  /** `undefined` until the first answer. */
  readonly total: number | undefined;
  readonly bytes: number;
  /** Of the whole list, in its order. Empty without grouping. */
  readonly groups: readonly FileGroup[];
  /** `undefined` while that part of the list is still loading. */
  readonly at: (index: number) => ReviewFile | undefined;
  /** Loads whatever part of the list is on screen. */
  readonly show: (first: number, last: number) => void;
}

/** A list of any length, of which only the parts on screen are loaded. */
export function useFileList(query: FileQuery, order: ListOrder, revision: number): FileList {
  const [state, setState] = useState<Pick<FileList, 'total' | 'bytes' | 'groups'>>();
  const [pages, setPages] = useState<ReadonlyMap<number, readonly ReviewFile[]>>(new Map());
  const asked = useRef(new Set<number>());
  /** Answers about an older version of the list are ignored. */
  const version = useRef(0);
  const visible = useRef<[number, number]>([0, 0]);
  const key = JSON.stringify([query, order]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for both.
  const load = useCallback(
    async (page: number, fresh = false) => {
      if (asked.current.has(page)) return;
      asked.current.add(page);
      const question = version.current;
      const [{ total, bytes, files }, groups] = await Promise.all([
        api.listFiles(query, order, page * PAGE),
        fresh && order.group !== 'none' ? api.listGroups(query, order) : null,
      ]);
      if (question !== version.current) return;
      setState((known) => ({
        total,
        bytes,
        groups: groups ?? (fresh ? [] : (known?.groups ?? [])),
      }));
      // The old rows stay until the new ones are here, so nothing flickers.
      setPages((known) => new Map(fresh ? [] : known).set(page, files));
    },
    [key],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: a revision means the files may have changed.
  useEffect(() => {
    version.current += 1;
    asked.current.clear();
    const page = Math.floor(visible.current[0] / PAGE);
    void load(page, true).then(() => load(Math.floor(visible.current[1] / PAGE)));
  }, [load, revision]);

  const show = useCallback(
    (first: number, last: number) => {
      visible.current = [first, last];
      for (let page = Math.floor(first / PAGE); page <= Math.floor(last / PAGE); page++) {
        void load(page);
      }
    },
    [load],
  );

  return {
    total: state?.total,
    bytes: state?.bytes ?? 0,
    groups: state?.groups ?? [],
    at: (index) => pages.get(Math.floor(index / PAGE))?.[index % PAGE],
    show,
  };
}
