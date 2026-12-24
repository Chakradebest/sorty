// Starts and stops the copy of Sorty that was built here, and no other.
import { spawn, spawnSync } from 'node:child_process';
import { DEMO, PORT, ROOT } from './harness.mjs';

const program = `${ROOT}target/debug/sorty.exe`;
/** Without this, tests would change the settings of the Sorty that is installed. */
export const WEB_VIEW = `${DEMO}web view`;

export function run(command, args, quiet = true) {
  const { status, stdout, stderr } = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (status !== 0) throw new Error(`${command} ${args.join(' ')}\n${stdout ?? ''}${stderr ?? ''}`);
}

export function stop() {
  const path = program.replaceAll('/', '\\');
  run('powershell', [
    '-NoProfile',
    '-Command',
    `Get-Process sorty -ErrorAction SilentlyContinue | Where-Object Path -eq '${path}' | Stop-Process -Force; exit 0`,
  ]);
}

export function start() {
  spawn(program, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      SORTY_DATA: `${DEMO}data`,
      WEBVIEW2_USER_DATA_FOLDER: WEB_VIEW,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    },
  }).unref();
}
