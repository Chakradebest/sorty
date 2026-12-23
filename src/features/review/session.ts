import { useSyncExternalStore } from 'react';
import type { FileQuery } from '@/ipc/generated/FileQuery';

/** What is being gone through: files from an inbox, or everything set aside. */
export type Source = FileQuery | 'later';

/** A folder's whole inbox, or the inbox of all folders. */
export function inboxOf(folderId: number | null): FileQuery {
  return { folderId, within: '', recursive: true, text: '', extensions: [] };
}

export function keyOf(source: Source): string {
  return source === 'later' ? 'later' : JSON.stringify(source);
}

export type ActionKind = 'keep' | 'later' | 'move' | 'trash' | 'rename' | 'skip';

export interface Entry {
  readonly source: Source;
  readonly kind: ActionKind;
  readonly file: { readonly id: number; readonly name: string; readonly size: number };
  /** In the backend's journal. Empty for skips, which it doesn't know about. */
  readonly operations: readonly number[];
}

export interface Session {
  readonly counts: Readonly<Record<ActionKind, number>>;
  readonly trashedBytes: number;
  /** Not offered again until the rest is done. */
  readonly skipped: readonly number[];
}

export interface History {
  readonly sessions: Readonly<Record<string, Session>>;
  readonly undo: readonly Entry[];
  readonly redo: readonly Entry[];
}

const emptySession: Session = {
  counts: { keep: 0, later: 0, move: 0, trash: 0, rename: 0, skip: 0 },
  trashedBytes: 0,
  skipped: [],
};
export const emptyHistory: History = { sessions: {}, undo: [], redo: [] };

export function sessionOf(history: History, source: Source): Session {
  return history.sessions[keyOf(source)] ?? emptySession;
}

/** Files dealt with. Renaming isn't a decision, and skipping puts one off. */
export function reviewed({ counts }: Session): number {
  return counts.keep + counts.later + counts.move + counts.trash;
}

function count(history: History, { source, kind, file }: Entry, by: 1 | -1): History['sessions'] {
  const session = sessionOf(history, source);
  const skipped = session.skipped.filter((id) => id !== file.id);
  return {
    ...history.sessions,
    [keyOf(source)]: {
      counts: { ...session.counts, [kind]: session.counts[kind] + by },
      trashedBytes: session.trashedBytes + (kind === 'trash' ? by * file.size : 0),
      skipped: kind === 'skip' && by === 1 ? [...skipped, file.id] : skipped,
    },
  };
}

export function did(history: History, entry: Entry): History {
  return {
    sessions: count(history, entry, 1),
    undo: [...history.undo, entry],
    redo: [],
  };
}

export function undid(history: History): History {
  const entry = history.undo.at(-1);
  if (!entry) return history;
  return {
    sessions: count(history, entry, -1),
    undo: history.undo.slice(0, -1),
    redo: [...history.redo, entry],
  };
}

export function redid(history: History): History {
  const entry = history.redo.at(-1);
  if (!entry) return history;
  return {
    sessions: count(history, entry, 1),
    undo: [...history.undo, entry],
    redo: history.redo.slice(0, -1),
  };
}

/** Catches up after an operation was undone from the activity list. */
export function forget(history: History, operation: number): History {
  const entry = history.undo.find(({ operations }) => operations.includes(operation));
  if (!entry) return history;
  const operations = entry.operations.filter((id) => id !== operation);
  return {
    ...history,
    sessions: operations.length === 0 ? count(history, entry, -1) : history.sessions,
    undo: history.undo.flatMap((known) => {
      if (known !== entry) return [known];
      return operations.length === 0 ? [] : [{ ...entry, operations }];
    }),
  };
}

/** Offers the skipped files again. */
export function resumeSkipped(history: History, source: Source): History {
  const session = sessionOf(history, source);
  return {
    ...history,
    sessions: { ...history.sessions, [keyOf(source)]: { ...session, skipped: [] } },
  };
}

// The backend keeps one undo history for the whole app, so this does too.
let current = emptyHistory;
const listeners = new Set<() => void>();

export function getHistory(): History {
  return current;
}

export function updateHistory(change: (history: History) => History): void {
  current = change(current);
  for (const listener of listeners) listener();
}

export function useHistory(): History {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getHistory);
}
