// Moves finished installers to installers/, under names without spaces, which GitHub
// would change. Used by the Release workflow.
import { globSync, mkdirSync, renameSync } from 'node:fs';
import { basename, join } from 'node:path';

const found = globSync([
  'target/**/bundle/nsis/*-setup.exe',
  'target/**/bundle/dmg/*.dmg',
  'target/**/bundle/appimage/*.AppImage',
  'target/**/bundle/deb/*.deb',
]);
if (found.length === 0) throw new Error('This build left no installers.');
mkdirSync('installers', { recursive: true });
for (const path of found) {
  const name = basename(path).replaceAll(' ', '-');
  renameSync(path, join('installers', name));
  console.log(name);
}
