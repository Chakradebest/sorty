// What is chosen in Settings has to last, whatever happens to the app or to the web
// view's own storage.
import { rmSync } from 'node:fs';
import { start, stop, WEB_VIEW } from '../app.mjs';
import { connect, finish, ok, sleep, until } from '../harness.mjs';

let c = await connect();
const look = () =>
  c.ev(
    `[document.documentElement.dataset.theme,JSON.parse(localStorage.getItem('sorty.appearance')??'{}').palette??null].join()`,
  );
const openSettings = async () => {
  await c.click(
    `[...document.querySelectorAll('nav [data-flow]')].find(b=>b.innerText.trim()==='Settings')`,
  );
  await sleep(1200);
};
/** Closes it as Task Manager does, or as a restart of the PC might. */
const again = async ({ wipe = false } = {}) => {
  c.close();
  stop();
  await sleep(1500);
  if (wipe) rmSync(WEB_VIEW, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  start();
  await sleep(4000);
  c = await connect();
};

const choose = async (theme) => {
  await openSettings();
  await c.click(
    `[...document.querySelectorAll('label')].find((label) => label.innerText.trim() === '${theme}')`,
  );
};

await choose('Blackout');
ok('theme changes', await until(async () => (await look()) === 'dark,blackout'), await look());
await again();
ok('it is still there after closing at once', (await look()) === 'dark,blackout', await look());

await choose('Vinyl');
await until(async () => (await look()).endsWith('vinyl'));
await sleep(300);
await again({ wipe: true });
ok('it survives an emptied web view', (await look()).endsWith('vinyl'), await look());
finish(c);
