// What every suite shares: a line to the running app, and a list of what passed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PORT = 9333;
export const ROOT = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/');
export const DEMO = `${ROOT}target/demo/`;
export const INBOX = `${DEMO}Demo Downloads/`;
export const SHOTS = `${ROOT}target/shots/`;
mkdirSync(SHOTS, { recursive: true });

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** An expression that finds the button with this name. */
export const btn = (name) =>
  `[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent).trim()===${JSON.stringify(name)})`;

/** Repeats a question until the answer is yes. */
export async function until(ask, ms = 5000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await ask()) return true;
    await sleep(25);
  }
  return false;
}

/** Talks to the web view through Chrome's debugging protocol. */
export async function connect() {
  let page;
  for (let tries = 0; !page && tries < 60; tries++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      page = pages.find(({ type }) => type === 'page');
    } catch {}
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('Sorty is not running with its debugging port open.');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = failed;
  });
  let last = 0;
  const waiting = new Map();
  const events = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) {
      events.push(message);
      return;
    }
    const { done, failed } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) failed(new Error(JSON.stringify(message.error)));
    else done(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((done, failed) => {
      last += 1;
      waiting.set(last, { done, failed });
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  /** Runs an expression in the page. */
  const ev = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  };
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(SHOTS + name, Buffer.from(data, 'base64'));
  };
  const key = async (key, code = key, windowsVirtualKeyCode = 0, modifiers = 0, text) => {
    const common = { key, code, windowsVirtualKeyCode, modifiers };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...common, ...(text && { text }) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...common });
  };
  /** Clicks the middle of whatever an expression finds. */
  const click = async (element) => {
    const [x, y] = await ev(
      `(()=>{const e=${element};e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
    );
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
  };
  /** Starts the page again with these appearance settings, or the usual ones. */
  const restart = async (preferences) => {
    const store = preferences
      ? `localStorage.setItem('sorty.appearance',${JSON.stringify(JSON.stringify(preferences))})`
      : 'localStorage.clear()';
    await ev(`${store};location.reload()`).catch(() => {});
    await sleep(2800);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  return { send, ev, shot, key, click, restart, events, close: () => socket.close() };
}

let fails = 0;
/** Notes whether something is as it should be. */
export function ok(name, passed, seen = '') {
  if (!passed) fails += 1;
  console.log(passed ? 'PASS' : 'FAIL', name, passed ? '' : JSON.stringify(seen));
}

/** Ends a suite. `expected` finds errors that belong to what was tested. */
export function finish({ events }, expected = () => false) {
  const errors = events
    .filter(
      ({ method, params }) =>
        method === 'Runtime.exceptionThrown' ||
        (method === 'Log.entryAdded' && params.entry.level === 'error'),
    )
    .map(({ params }) => JSON.stringify(params))
    .filter((error) => !expected(error));
  ok(
    'no errors in the page',
    errors.length === 0,
    errors.map((error) => error.slice(0, 400)),
  );
  console.log(`${fails} failed`);
  process.exit(fails === 0 ? 0 : 1);
}
