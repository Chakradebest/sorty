import fs from 'node:fs';
import { connect, DEMO, finish, ok, sleep, until } from '../harness.mjs';

const c = await connect();
await c.restart();
const D = DEMO,
  IN = `${D}Demo Downloads/`,
  has = fs.existsSync;

const name = () => c.ev(`document.querySelector('h2[title]')?.title??null`);
const mouse = (type, [x, y], b = 0) =>
  c.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: b || type !== 'mouseMoved' ? 'left' : 'none',
    buttons: b,
    clickCount: 1,
  });
const at = (s) =>
  c.ev(
    `(()=>{const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
ok(
  'pockets shown',
  await until(() => c.ev(`document.querySelectorAll('[data-pocket]').length===3`)),
  await c.ev(`document.querySelector('[aria-label="Move to"]')?.innerText`),
);
const folders = await c.ev(`[...document.querySelectorAll('[data-pocket]')].map(p=>p.title)`);
console.log(folders.join(' | '));
const ids = await c.ev(`[...document.querySelectorAll('[data-pocket]')].map(p=>p.dataset.pocket)`);
const first = await name();
const card = await at('[data-card]');
const p2 = await at(`[data-pocket="${ids[1]}"]`);
await mouse('mousePressed', card, 1);
for (let i = 1; i <= 20; i++) {
  await mouse(
    'mouseMoved',
    [card[0] + ((p2[0] - card[0]) * i) / 20, card[1] + ((p2[1] - card[1]) * i) / 20],
    1,
  );
  await sleep(12);
}
await sleep(300);
await c.shot('p1.png');
ok(
  'pocket opens under the file',
  (await c.ev(`document.querySelector('[data-open=true]')?.dataset.pocket`)) === ids[1],
);
await mouse('mouseReleased', p2, 0);
ok('thrown in', await until(() => has(`${folders[1].replaceAll('\\', '/')}/${first}`)), first);
await until(async () => (await name()) !== first);
await sleep(700);
await c.shot('p2.png');
const second = await name();
await c.key('1', 'Digit1', 49);
ok('key 1 moves', await until(() => has(`${folders[0].replaceAll('\\', '/')}/${second}`)), second);
await sleep(600);
ok(
  'places stay put',
  JSON.stringify(
    await c.ev(`[...document.querySelectorAll('[data-pocket]')].map(p=>p.dataset.pocket)`),
  ) === JSON.stringify(ids),
);
await c.key('z', 'KeyZ', 90, 2);
ok('undo', await until(() => has(IN + second)));
await sleep(700);
// a habit
await c.ev(`localStorage.setItem('sorty.habits',JSON.stringify({pdf:{[${ids[2]}]:3}}))`);
await c.key('i', 'KeyI', 73);
await sleep(300);
await c.shot('p3.png');
if ((await name()).endsWith('.pdf')) {
  ok(
    'suggests',
    (await c.ev(`document.querySelector('[data-suggested=true]')?.dataset.pocket`)) === ids[2],
  );
  const n = await name();
  await c.ev('document.activeElement.blur()');
  await c.key('Enter', 'Enter', 13, 0, '\r');
  ok('Enter accepts', await until(() => has(`${folders[2].replaceAll('\\', '/')}/${n}`)), n);
}
finish(c);
