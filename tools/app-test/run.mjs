// Tests the real app, with real files in target/demo and real mouse and key events.
//
//   npm run app:test              builds the app and runs every suite
//   npm run app:test -- folders   only this one; --no-build keeps the last build
//
// Windows only. Needs Python with Pillow for the demo files; ffmpeg adds a video.
// Only the copy of Sorty built here is ever started or stopped.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEMO, PORT, ROOT, sleep } from './harness.mjs';

/** Which demo files each suite needs, as demo.py calls them. */
const suites = {
  review: [],
  lists: ['many'],
  folders: ['inside'],
  pockets: ['pockets'],
  sidebar: ['pockets'],
  controls: ['pockets'],
  frost: ['pockets'],
  smoothness: ['pockets'],
};
const here = fileURLToPath(new URL('./', import.meta.url));
const program = `${ROOT}target/debug/sorty.exe`;

function run(command, args, quiet = true) {
  const { status, stdout, stderr } = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (status !== 0) throw new Error(`${command} ${args.join(' ')}\n${stdout ?? ''}${stderr ?? ''}`);
}

function stop() {
  const path = program.replaceAll('/', '\\');
  run('powershell', [
    '-NoProfile',
    '-Command',
    `Get-Process sorty -ErrorAction SilentlyContinue | Where-Object Path -eq '${path}' | Stop-Process -Force; exit 0`,
  ]);
}

function start() {
  spawn(program, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      SORTY_DATA: `${DEMO}data`,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    },
  }).unref();
}

async function prepare(parts) {
  stop();
  await sleep(800);
  run('python', [`${here}demo.py`, 'files', ...parts]);
  // The first start makes the database that the folders are then added to.
  start();
  while (!existsSync(`${DEMO}data/sorty.db`)) await sleep(200);
  await sleep(2500);
  stop();
  await sleep(800);
  run('python', [`${here}demo.py`, 'database', ...parts]);
  start();
  await sleep(4000);
}

const wanted = process.argv.slice(2).filter((name) => !name.startsWith('--'));
const unknown = wanted.find((name) => !(name in suites));
if (unknown) throw new Error(`No suite is called ${unknown}. There are: ${Object.keys(suites)}`);
stop();
if (!process.argv.includes('--no-build')) {
  run('cmd', ['/c', 'npm run tauri -- build --debug --no-bundle'], false);
}
const failed = [];
for (const [name, parts] of Object.entries(suites)) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  console.log(`\n${name}`);
  await prepare(parts);
  const { status } = spawnSync(process.execPath, [`${here}suites/${name}.mjs`], {
    stdio: 'inherit',
    timeout: 120_000,
  });
  if (status !== 0) failed.push(name);
}
stop();
console.log(failed.length === 0 ? '\nEverything passed.' : `\nFailed: ${failed.join(', ')}`);
process.exit(failed.length === 0 ? 0 : 1);
