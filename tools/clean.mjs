// Frees the space that building takes up. Everything it removes is made again by the
// next build, and none of it is in Git.
//
//   npm run clean            build leftovers and demo files
//   npm run clean -- --all   packages too; `npm ci` brings them back from npm's cache
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';

const folders = ['target', 'dist', 'dist-light', 'installers'];
if (process.argv.includes('--all')) folders.push('node_modules');

for (const folder of folders) {
  if (!existsSync(folder)) continue;
  // Never something that Git keeps.
  const kept = execFileSync('git', ['ls-files', '--', folder], { encoding: 'utf8' }).trim();
  if (kept !== '') throw new Error(`${folder} has files that belong to the project.`);
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  console.log(`Removed ${folder}`);
}
