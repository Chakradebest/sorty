import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/toast';
import { api, toAppError } from '@/ipc/client';
import type { AppError } from '@/ipc/generated/AppError';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { fileErrorMessage } from './messages';
import {
  type ActionKind,
  did,
  getHistory,
  keyOf,
  redid,
  resumeSkipped,
  type Source,
  sessionOf,
  undid,
  updateHistory,
} from './session';

/** How the change on screen came about, which decides how it moves. */
export interface Motion {
  /** Keyboard actions repeat hundreds of times, so they don't animate. */
  readonly animated: boolean;
  readonly action: ActionKind | null;
  readonly direction: 'forward' | 'back';
  /** Files fly into the button that was used. Set by the screen. */
  readonly playful?: boolean;
}

export interface ReviewState {
  /** `undefined` until the first answer, `null` when there's nothing left. */
  readonly current: ReviewFile | null | undefined;
  readonly upcoming: readonly ReviewFile[];
  readonly remaining: number;
  readonly busy: boolean;
  readonly motion: Motion;
}

interface ReviewOptions {
  /** Changes whenever the files on disk may have. */
  revision: number;
  /** Called after every change, so counts elsewhere can follow. */
  onChange: () => void;
  /** Begins with this file instead of the first. */
  startAt?: number | undefined;
}

export function useReview(source: Source, { revision, onChange, startAt }: ReviewOptions) {
  const toast = useToast();
  const [files, setFiles] = useState<readonly ReviewFile[]>();
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [motion, setMotion] = useState<Motion>({
    animated: false,
    action: null,
    direction: 'forward',
  });
  /** Set while an action runs, so a held key can't act on the next file too. */
  const locked = useRef(false);
  /** Answers to older questions are ignored. */
  const latest = useRef(0);
  const currentId = useRef<number | undefined>(startAt);
  const key = keyOf(source);
  // `source` is a new object on every render; its key isn't.
  const stable = useRef(source);
  stable.current = source;

  const load = useCallback(async (first?: number) => {
    latest.current += 1;
    const question = latest.current;
    const { skipped } = sessionOf(getHistory(), stable.current);
    const queue = await api.reviewQueue(stable.current, skipped, first ?? null);
    if (question !== latest.current) return;
    currentId.current = queue.files[0]?.id;
    setFiles(queue.files);
    setRemaining(queue.remaining);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new source or revision is the reason to load.
  useEffect(() => {
    // Keep showing the same file if it's still there.
    void load(currentId.current);
  }, [load, key, revision]);

  const report = useCallback(
    async (error: AppError, name: string) => {
      toast.show({ text: fileErrorMessage(error, name) });
      // The list was out of date; show the file as it is now, or move on.
      if (error.code === 'file_changed' || error.code === 'file_missing') {
        await load(currentId.current);
        onChange();
      }
    },
    [load, onChange, toast],
  );

  /** Runs one thing at a time. Resolves to whether it worked. */
  const exclusively = useCallback(async (work: () => Promise<void>): Promise<boolean> => {
    if (locked.current) return false;
    locked.current = true;
    const slow = setTimeout(() => setBusy(true), 150);
    try {
      await work();
      return true;
    } finally {
      clearTimeout(slow);
      setBusy(false);
      locked.current = false;
    }
  }, []);

  /**
   * Does something to the current file and shows the next one. The journal is
   * written before the file leaves the screen. Errors in `handled` are thrown
   * for the caller; others are shown.
   */
  const act = useCallback(
    async (
      kind: Exclude<ActionKind, 'rename'>,
      animated: boolean,
      run: (file: ReviewFile) => Promise<number | null> = async () => null,
      handled: readonly AppError['code'][] = [],
    ): Promise<boolean> => {
      const file = files?.[0];
      if (!file) return false;
      return exclusively(async () => {
        const operation = await run(file);
        // An "Undo" still on screen would now reverse this action instead.
        toast.clear();
        updateHistory((history) =>
          did(history, {
            source: stable.current,
            kind,
            file,
            operations: operation === null ? [] : [operation],
          }),
        );
        setMotion({ animated, action: kind, direction: 'forward' });
        currentId.current = files[1]?.id;
        // The next file is already here; the rest catches up behind it.
        if (files.length > 1) {
          setFiles(files.slice(1));
          setRemaining((count) => count - 1);
        }
        await load(files[1]?.id);
        onChange();
      }).catch(async (reason) => {
        const error = toAppError(reason);
        if (handled.includes(error.code)) throw error;
        await report(error, file.name);
        return false;
      });
    },
    [exclusively, files, load, onChange, report, toast],
  );

  const rename = useCallback(
    async (name: string) => {
      const file = files?.[0];
      if (!file) return;
      await exclusively(async () => {
        const operation = await api.renameFile(file.id, name);
        toast.clear();
        updateHistory((history) =>
          did(history, { source: stable.current, kind: 'rename', file, operations: [operation] }),
        );
        await load(file.id);
      });
    },
    [exclusively, files, load, toast],
  );

  const step = useCallback(
    async (direction: 'undo' | 'redo', animated: boolean) => {
      const entry = getHistory()[direction].at(-1);
      if (!entry) return;
      await exclusively(async () => {
        if (entry.kind !== 'skip') await api[direction]();
        toast.clear();
        updateHistory(direction === 'undo' ? undid : redid);
        const back = direction === 'undo';
        setMotion({ animated, action: entry.kind, direction: back ? 'back' : 'forward' });
        const here = keyOf(entry.source) === keyOf(stable.current);
        const showsIt = here && (back || entry.kind === 'rename');
        await load(showsIt ? entry.file.id : currentId.current);
        onChange();
        if (!here && back) toast.show({ text: `Put ${entry.file.name} back in its folder` });
      }).catch((reason) => report(toAppError(reason), entry.file.name));
    },
    [exclusively, load, onChange, report, toast],
  );

  const reviewSkipped = useCallback(async () => {
    updateHistory((history) => resumeSkipped(history, stable.current));
    await load();
  }, [load]);

  /** Begins with the first file again, such as after the order was changed. */
  const restart = useCallback(() => load(), [load]);

  const state: ReviewState = {
    current: files && (files[0] ?? null),
    upcoming: files?.slice(1) ?? [],
    remaining,
    busy,
    motion,
  };
  return { state, act, rename, step, reviewSkipped, restart, report };
}

export type Review = ReturnType<typeof useReview>;
