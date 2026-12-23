import { expect, it } from 'vitest';
import {
  type ActionKind,
  did,
  type Entry,
  emptyHistory,
  forget,
  inboxOf,
  redid,
  resumeSkipped,
  reviewed,
  sessionOf,
  undid,
} from './session';

const source = inboxOf(1);
const entry = (kind: ActionKind, id = 1): Entry => ({
  source,
  kind,
  file: { id, name: `${id}.txt`, size: 100 },
  operations: kind === 'skip' ? [] : [id],
});

it('counts decisions, but not renames or skips', () => {
  const kinds: ActionKind[] = ['keep', 'later', 'move', 'trash', 'rename', 'skip'];
  const history = kinds.reduce((state, kind, id) => did(state, entry(kind, id)), emptyHistory);
  const session = sessionOf(history, source);
  expect(reviewed(session)).toBe(4);
  expect(session.trashedBytes).toBe(100);
  expect(session.skipped).toEqual([5]);
  expect(reviewed(sessionOf(history, 'later'))).toBe(0);
});

it('undo and redo mirror each other', () => {
  const before = did(did(emptyHistory, entry('trash')), entry('skip', 2));
  const back = undid(undid(before));
  expect(sessionOf(back, source)).toEqual(sessionOf(emptyHistory, source));
  expect(redid(redid(back))).toEqual(before);
});

it('a new action ends what could be redone', () => {
  const history = did(undid(did(emptyHistory, entry('keep'))), entry('later'));
  expect(history.redo).toEqual([]);
});

it('a skipped file that is then kept is no longer waiting', () => {
  const history = did(did(emptyHistory, entry('skip')), entry('keep'));
  expect(sessionOf(history, source).skipped).toEqual([]);
});

it('skipped files can be offered again', () => {
  const history = resumeSkipped(did(emptyHistory, entry('skip')), source);
  expect(sessionOf(history, source).skipped).toEqual([]);
});

it('undo with nothing done changes nothing', () => {
  expect(undid(emptyHistory)).toBe(emptyHistory);
  expect(redid(emptyHistory)).toBe(emptyHistory);
});

it('forgets an operation that was undone elsewhere', () => {
  const batch = { ...entry('move', 3), operations: [3, 4] };
  const history = did(did(emptyHistory, entry('trash', 1)), batch);
  const without = forget(forget(history, 1), 3);
  expect(without.undo.map(({ operations }) => operations)).toEqual([[4]]);
  expect(reviewed(sessionOf(without, source))).toBe(1);
  expect(forget(without, 99)).toBe(without);
});
