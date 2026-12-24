import { expect, it } from 'vitest';
import { type SizedFolder, sortFolders } from './use-subfolders';

const folder = (name: string, bytes: number | undefined, modifiedAt = 0): SizedFolder => ({
  key: name,
  name,
  path: name,
  files: 0,
  pending: 0,
  modifiedAt,
  size: bytes === undefined ? undefined : { bytes, files: 1, complete: true },
});
const names = (folders: readonly SizedFolder[]) => folders.map(({ name }) => name);

it('sorts folders like the files below them', () => {
  const folders = [folder('b 10', 5, 1), folder('B 9', 9, 3), folder('a', 5, 2)];
  expect(names(sortFolders(folders, 'name', false))).toEqual(['a', 'B 9', 'b 10']);
  expect(names(sortFolders(folders, 'name', true))).toEqual(['b 10', 'B 9', 'a']);
  expect(names(sortFolders(folders, 'size', true))).toEqual(['B 9', 'a', 'b 10']);
  expect(names(sortFolders(folders, 'modified', true))).toEqual(['B 9', 'a', 'b 10']);
  // Folders have no type.
  expect(names(sortFolders(folders, 'type', true))).toEqual(['a', 'B 9', 'b 10']);
});

it('waits for every size before sorting by it', () => {
  const folders = [folder('b', 1), folder('c', undefined), folder('a', 9)];
  expect(names(sortFolders(folders, 'size', true))).toEqual(['a', 'b', 'c']);
});
