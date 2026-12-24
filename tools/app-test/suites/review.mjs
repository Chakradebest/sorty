import fs from 'node:fs';
import { btn, connect, DEMO, finish, ok, sleep, until } from '../harness.mjs';

const c = await connect();
await c.restart();
const D = DEMO,
  IN = `${D}Demo Downloads/`,
  OUT = `${D}Invoices/`;
const has = (p) => fs.existsSync(p);

const name = () => c.ev(`document.querySelector('h2[title]')?.title??null`);
const text = () => c.ev(`document.body.innerText`);

const press = (k, vk, mods = 0, code = k, t) => c.key(k, code, vk, mods, t);
const undo = () => press('z', 90, 2, 'KeyZ');
const box = () =>
  c.ev(
    `(()=>{const r=document.querySelector('[role=toolbar]').parentElement.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height*.35,r.width,r.height]})()`,
  );
const mouse = (type, x, y, b = 1) =>
  c.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: type === 'mouseMoved' && !b ? 'none' : 'left',
    buttons: b,
    clickCount: 1,
  });
async function drag(dx, dy, { steps = 14, wait = 8, hold = 0, shot } = {}) {
  const [x, y] = await box();
  await mouse('mousePressed', x, y);
  for (let i = 1; i <= steps; i++) {
    await mouse('mouseMoved', x + (dx * i) / steps, y + (dy * i) / steps);
    await sleep(wait);
  }
  if (hold) await sleep(hold);
  if (shot) await c.shot(shot);
  await mouse('mouseReleased', x + dx, y + dy, 0);
}
const first = await name();
ok('starts at the newest file', first === 'Beach walk.jpg', first);
const [, , W] = await box();
await drag(W * 0.15, 0, { wait: 20, hold: 200, shot: 'g-short.png' });
await sleep(600);
ok(
  'short drag returns',
  (await name()) === first &&
    Math.abs(
      await c.ev(
        `new DOMMatrix(getComputedStyle(document.querySelector('[role=toolbar]').previousElementSibling).transform).e`,
      ),
    ) < 1,
);
await drag(W * 0.4, 0, { wait: 20, hold: 200, shot: 'g-keep.png' });
ok(
  'drag right keeps',
  await until(async () => (await name()) === 'Annual report 2026.pdf'),
  await name(),
);
await sleep(500);
await drag(-W * 0.4, 0, { wait: 20, hold: 100 });
ok(
  'drag left on a PDF: later',
  await until(async () => (await name()) === 'Clip.mp4'),
  await name(),
);
await sleep(400);
{
  const [_x, _y] = await box(); /* up, starting beside the video */
  const p = await c.ev(
    `(()=>{const r=document.querySelector('[role=toolbar]').parentElement.getBoundingClientRect();return [r.x+r.width/2,r.bottom-8]})()`,
  );
  await mouse('mousePressed', p[0], p[1]);
  for (let i = 1; i <= 14; i++) {
    await mouse('mouseMoved', p[0], p[1] - (300 * i) / 14);
    await sleep(15);
  }
  await sleep(100);
  await mouse('mouseReleased', p[0], p[1] - 300, 0);
}
ok('drag up skips', await until(async () => (await name()) === 'notes.md'), await name());
ok(
  'progress',
  (await text()).includes('2 of 18 reviewed'),
  (await text()).match(/\d+ of \d+ reviewed/)?.[0],
);
await undo();
ok('undo the skip', await until(async () => (await name()) === 'Clip.mp4'));
await press(' ', 32, 0, 'Space', ' ');
await sleep(700);
ok(
  'Space plays video',
  await c.ev(
    `!document.querySelector('video').paused && document.querySelector('video').currentTime>0`,
  ),
);
await press(' ', 32, 0, 'Space', ' ');
await undo();
ok('undo Later', await until(async () => (await name()) === 'Annual report 2026.pdf'));
// trash through the real bin
await press('Delete', 46);
ok('Delete trashes', await until(() => !has(`${IN}Annual report 2026.pdf`)));
await until(async () => (await text()).includes('to the Recycle Bin'));
await sleep(250);
await c.shot('g-toast.png');
await c.click(`[...document.querySelectorAll('li button')].find(b=>b.textContent==='Undo')`);
ok(
  'toast Undo restores it',
  (await until(() => has(`${IN}Annual report 2026.pdf`))) &&
    (await until(async () => (await name()) === 'Annual report 2026.pdf')),
);
// two fast deletes must hit one file each at most
await sleep(400);
await Promise.all([press('Delete', 46), press('Delete', 46)]);
await sleep(900);
ok(
  'two instant presses: no double',
  has(`${IN}Annual report 2026.pdf`) === false && has(`${IN}Clip.mp4`),
  '',
);
await undo();
await until(() => has(`${IN}Annual report 2026.pdf`));
await sleep(300);
// move with conflict
fs.writeFileSync(`${OUT}Annual report 2026.pdf`, 'precious');
await press('m', 77, 0, 'KeyM');
await until(() => c.ev(`!!document.querySelector('[role=menu]')`));
await sleep(250);
await c.shot('g-move.png');
await press('1', 49, 0, 'Digit1');
ok('conflict asks', await until(async () => (await text()).includes('already has a file named')));
await sleep(250);
await c.shot('g-conflict.png');
await c.click(btn('Keep both'));
ok(
  'keeps both',
  (await until(() => has(`${OUT}Annual report 2026 (2).pdf`))) &&
    fs.readFileSync(`${OUT}Annual report 2026.pdf`, 'utf8') === 'precious' &&
    !has(`${IN}Annual report 2026.pdf`),
);
await sleep(300);
await undo();
ok(
  'undo the move',
  await until(() => has(`${IN}Annual report 2026.pdf`) && !has(`${OUT}Annual report 2026 (2).pdf`)),
);
await press('y', 89, 2, 'KeyY');
ok('redo the move', await until(() => has(`${OUT}Annual report 2026 (2).pdf`)));
await undo();
await until(() => has(`${IN}Annual report 2026.pdf`));
await sleep(300);
// rename
await press('F2', 113);
await until(() => c.ev(`document.activeElement.tagName==='INPUT'`));
await sleep(200);
ok(
  'selects the name without extension',
  (await c.ev(
    `(()=>{const i=document.activeElement;return i.value.slice(i.selectionStart,i.selectionEnd)})()`,
  )) === 'Annual report 2026',
);
await c.send('Input.insertText', { text: 'a:b' });
await sleep(200);
ok('bad character explained', (await text()).includes('Names can’t contain :'));
await c.shot('g-rename.png');
await press('a', 65, 2, 'KeyA');
await c.send('Input.insertText', { text: 'Report final.pdf' });
await sleep(150);
await press('Enter', 13, 0, 'Enter', '\r');
ok(
  'renamed on disk and on screen',
  (await until(() => has(`${IN}Report final.pdf`))) &&
    (await until(async () => (await name()) === 'Report final.pdf')),
);
await sleep(300);
await undo();
ok(
  'undo the rename',
  await until(
    async () => has(`${IN}Annual report 2026.pdf`) && (await name()) === 'Annual report 2026.pdf',
  ),
);
// a file that changes or disappears behind our back
await press('ArrowRight', 39);
await until(async () => (await name()) === 'Clip.mp4');
fs.renameSync(`${IN}Clip.mp4`, `${D}Clip.mp4`);
await press('ArrowRight', 39);
ok(
  'missing file explained',
  (await until(async () => (await text()).includes('is no longer there'))) &&
    (await until(async () => (await name()) === 'notes.md')),
);
fs.renameSync(`${D}Clip.mp4`, `${IN}Clip.mp4`);
fs.appendFileSync(`${IN}notes.md`, '\nmore');
await press('Delete', 46);
ok(
  'changed file is shown again, not trashed',
  (await until(async () => (await text()).includes('has changed since'))) &&
    has(`${IN}notes.md`) &&
    (await name()) === 'notes.md',
);
// later list
await press('ArrowLeft', 37);
await until(async () => (await name()) === 'drawing.svg');
await sleep(500);
await c.click(
  `[...document.querySelectorAll('nav button')].find(b=>b.textContent.startsWith('Later'))`,
);
ok('Later list', await until(async () => (await name()) === 'notes.md'));
await sleep(300);
await c.shot('g-later.png');
// layout at the smallest size, light theme, details overlay
await c.send('Emulation.setDeviceMetricsOverride', {
  width: 880,
  height: 600,
  deviceScaleFactor: 1.5,
  mobile: false,
});
await sleep(300);
await c.shot('g-small.png');
await press('i', 73, 0, 'KeyI');
await sleep(200);
ok(
  'fits the smallest window',
  await c.ev(
    `(()=>{const b=document.querySelector('[role=toolbar]').getBoundingClientRect(),s=document.querySelector('[role=toolbar]').parentElement.getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth&&b.left>=s.left&&b.right<=s.right})()`,
  ),
);
await c.send('Emulation.clearDeviceMetricsOverride');
await press('i', 73, 0, 'KeyI');
await press('?', 191, 8, 'Slash', '?');
await sleep(300);
await c.shot('g-keys.png');
await press('Escape', 27);
// The video that was taken away while it was on screen.
finish(c, (error) => error.includes('404') && error.includes('sorty-preview'));
