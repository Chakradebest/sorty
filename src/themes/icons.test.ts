// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { iconGroups } from './icons';

it('offers the same icons everywhere', () => {
  const offered = iconGroups.flatMap(({ icons }) => Object.keys(icons)).sort();
  const names = (folder: string) => readdirSync(folder).map((file) => file.replace(/\.\w+$/, ''));
  expect(names('src/assets/icons').sort()).toEqual(offered);
  expect(names('src-tauri/icons/choices').sort()).toEqual(offered);
  const list =
    /icons!\[\n([^\]]+)\]/.exec(readFileSync('src-tauri/src/icon.rs', 'utf8'))?.[1] ?? '';
  expect([...list.matchAll(/"(\w+)"/g)].map(([, name]) => name).sort()).toEqual(offered);
});
