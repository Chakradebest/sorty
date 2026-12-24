import fs from 'node:fs';
import { btn, connect, DEMO, finish, ok, sleep, until } from '../harness.mjs';

const c = await connect();
await c.restart();
const D = DEMO,
  IN = `${D}Demo Downloads/`,
  OUT = `${D}Invoices/`,
  has = fs.existsSync;
const text = () => c.ev(`document.querySelector('main').innerText`);
const press = (k, vk, m = 0, code = k, t) => c.key(k, code, vk, m, t);
const nav = (t) =>
  c.click(`[...document.querySelectorAll('nav button')].find(b=>b.textContent.startsWith('${t}'))`);
const rows = () =>
  c.ev(
    `[...document.querySelectorAll('[role=option]')].map(r=>r.innerText.split('\\n')[0]).filter(Boolean)`,
  );
const sel = () => c.ev(`document.querySelectorAll('[role=option][aria-selected=true]').length`);
await c.click(`[...document.querySelectorAll('.segment')].find(l=>l.innerText==='List')`);
ok('list opens', await until(async () => (await rows()).length > 5));
ok('subfolders shown', (await text()).includes('Archive') && (await text()).includes('Trip'));
await sleep(300);
await c.shot('h-list.png');
await c.click(`document.querySelector('[role=option][aria-label^="Open folder Archive"]')`);
ok('opens a subfolder', await until(async () => (await text()).includes('1,500 files')));
await c.ev(`document.querySelector('[role=listbox]').focus()`);
await press('End', 35);
ok(
  'jumps to the end of 1,500',
  await until(async () => (await rows()).some((r) => r === 'Scan 1499.txt')),
  (await rows()).slice(-2),
);
const drawn = await c.ev(`document.querySelectorAll('[role=option]').length`);
ok('draws only what is visible', drawn < 60, drawn);
await press('a', 65, 2, 'KeyA');
ok('Ctrl+A selects all', await until(async () => (await text()).includes('1,500 selected')));
await press('Escape', 27);
// search
await press('f', 70, 2, 'KeyF');
await sleep(100);
const t0 = Date.now();
await c.send('Input.insertText', { text: 'invoice' });
ok(
  'search finds files',
  await until(async () => (await rows()).filter((r) => /^Invoice \d/.test(r)).length === 3),
  await rows(),
);
console.log('  search shown after', Date.now() - t0, 'ms');
await sleep(700);
await c.click(
  `[...document.querySelectorAll('[role=option]')].find(r=>r.innerText.startsWith('Invoice 2'))`,
);
await sleep(500);
const p = await c.ev(
  `(()=>{const r=[...document.querySelectorAll('[role=option]')].find(r=>r.innerText.startsWith('Invoice 3')).getBoundingClientRect();return [r.x+80,r.y+20]})()`,
);
for (const type of ['mousePressed', 'mouseReleased'])
  await c.send('Input.dispatchMouseEvent', {
    type,
    x: p[0],
    y: p[1],
    button: 'left',
    clickCount: 1,
    modifiers: 2,
  });
ok('Ctrl+click adds', (await sel()) === 2, await sel());
await sleep(200);
await c.shot('h-search.png');
await c.click(btn('Move'));
await until(() => c.ev(`!!document.querySelector('[role=menu]')`));
await sleep(200);
await press('1', 49, 0, 'Digit1');
ok(
  'batch asks with count and size',
  await until(async () =>
    (await c.ev(`document.querySelector('[role=alertdialog]')?.innerText??''`)).includes(
      'Move 2 files to Invoices?',
    ),
  ),
);
await sleep(200);
await c.shot('h-confirm.png');
await c.click(btn('Move 2 files'));
ok(
  'batch moved',
  await until(
    () => has(`${OUT}Invoice 2.pdf`) && has(`${OUT}Invoice 3.pdf`) && !has(`${IN}Invoice 2.pdf`),
  ),
);
await sleep(400);
await c.ev(`document.querySelector('main').focus()`);
await c.ev(`document.activeElement.blur()`);
await press('z', 90, 2, 'KeyZ');
ok(
  'one Ctrl+Z puts both back',
  await until(
    () => has(`${IN}Invoice 2.pdf`) && has(`${IN}Invoice 3.pdf`) && !has(`${OUT}Invoice 2.pdf`),
  ),
);
// open a specific file
await sleep(400);
await c.ev(
  `(()=>{const r=[...document.querySelectorAll('[role=option]')].find(r=>r.innerText.startsWith('Invoice 1'));r.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))})()`,
);
ok(
  'double-click reviews that file',
  await until(
    async () => (await c.ev(`document.querySelector('h2[title]')?.title`)) === 'Invoice 1.pdf',
  ),
);
// duplicates
await nav('Duplicates');
await sleep(200);
await c.click(btn('Find duplicates'));
ok(
  'finds identical files',
  await until(async () => /3 groups/.test(await text())),
  (await text()).slice(0, 200),
);
await c.click(btn('Select all but the oldest'));
await sleep(300);
await c.shot('h-dupes.png');
const before = fs.readdirSync(IN, { recursive: true }).length;
await c.click(btn('Trash'));
await sleep(300);
await c.click(`[...document.querySelectorAll('[role=alertdialog] button')].at(-1)`);
ok(
  'extra copies trashed, one stays',
  (await until(async () => (await text()).includes('No duplicates'))) &&
    fs.readdirSync(IN, { recursive: true }).length === before - 4,
  fs.readdirSync(IN, { recursive: true }).length - before,
);
await c.ev(`document.activeElement.blur()`);
await press('z', 90, 2, 'KeyZ');
ok(
  'undo brings all four back',
  await until(() => fs.readdirSync(IN, { recursive: true }).length === before),
);
// rules
await c.ev(
  `(async()=>{const i=window.__TAURI_INTERNALS__.invoke;const d=await i('destinations_recent');await i('rule_save',{id:null,rule:{name:'',enabled:true,folderId:null,extensions:['pdf'],nameContains:'invoice',minSize:0,minAgeDays:0,destinationId:d[0].id}})})()`,
);
await nav('Rules');
await sleep(300);
await c.click(btn('Preview'));
ok('rule plan', await until(async () => (await text()).includes('3 files would move')));
await sleep(200);
await c.shot('h-rules.png');
await c.click(btn('Move 3 files'));
ok('rule applied', await until(() => [1, 2, 3].every((n) => has(`${OUT}Invoice ${n}.pdf`))));
await nav('Activity');
await sleep(500);
await c.shot('h-activity.png');
await c.click(`document.querySelector('main li button')`);
ok(
  'undo one entry',
  await until(() => [1, 2, 3].filter((n) => has(`${OUT}Invoice ${n}.pdf`)).length === 2),
);
await c.ev(`document.activeElement.blur()`);
await sleep(300);
await press('z', 90, 2, 'KeyZ');
ok(
  'Ctrl+Z undoes the rest of that batch',
  await until(() => [1, 2, 3].filter((n) => has(`${OUT}Invoice ${n}.pdf`)).length === 0),
);
await nav('Settings');
await sleep(400);
await c.shot('h-settings.png');
await c.send('Emulation.setDeviceMetricsOverride', {
  width: 880,
  height: 600,
  deviceScaleFactor: 1.5,
  mobile: false,
});
for (const t of ['Demo', 'Duplicates', 'Rules', 'Activity', 'Settings']) {
  await nav(t);
  await sleep(250);
  ok(
    `fits small: ${t}`,
    await c.ev(
      `document.documentElement.scrollWidth<=innerWidth&&document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth`,
    ),
  );
}
await c.click(
  `[...document.querySelectorAll('nav button')].find(b=>b.textContent.startsWith('Demo'))`,
);
await sleep(200);
await c.click(`[...document.querySelectorAll('.segment')].find(l=>l.innerText==='List')`);
await sleep(500);
await c.shot('h-small.png');
await c.send('Emulation.clearDeviceMetricsOverride');
finish(c);
