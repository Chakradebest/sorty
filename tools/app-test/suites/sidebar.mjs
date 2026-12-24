import { connect, finish, INBOX, ok, sleep } from '../harness.mjs';

const c = await connect();
await c.restart({
  theme: 'light',
  sidebar: 'rail',
  folderColors: { [INBOX.slice(0, -1).replaceAll('/', '\\')]: '#f2762e' },
});
const at = (n) =>
  c.ev(
    `(()=>{const b=[...document.querySelectorAll('nav button')].find(b=>b.innerText.trim().startsWith('${n}')||b.textContent.includes('${n}'));const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
const width = () => c.ev(`document.querySelector('.app-sidebar').offsetWidth`);
const w = await width();
const [x, y] = await at('Duplicates');
await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
await sleep(1100);
ok(
  'tip names the icon',
  await c.ev(
    `[...document.querySelectorAll('[role=tooltip]')].some(t=>t.textContent.includes('Duplicates'))`,
  ),
);
await c.shot('ra.png');
const p = await at('Search');
for (const type of ['mousePressed', 'mouseReleased'])
  await c.send('Input.dispatchMouseEvent', {
    type,
    x: p[0],
    y: p[1],
    button: 'left',
    clickCount: 1,
  });
await sleep(600);
ok(
  'search field has the focus',
  await c.ev(`document.activeElement.type==='search'`),
  await c.ev(`document.activeElement.outerHTML.slice(0,99)`),
);
await c.send('Input.insertText', { text: 'note' });
await sleep(900);
ok('finds files', await c.ev(`document.querySelectorAll('[role=option]').length>0`));
ok('sidebar keeps its width', (await width()) === w);
await c.shot('rb.png');
await c.key('Escape', 'Escape', 27);
await sleep(400);
ok('Escape closes the field', await c.ev(`!document.querySelector('.search-pop')`));
const s = await at('Settings');
for (const type of ['mousePressed', 'mouseReleased'])
  await c.send('Input.dispatchMouseEvent', {
    type,
    x: s[0],
    y: s[1],
    button: 'left',
    clickCount: 1,
  });
let bars = 0;
for (let i = 0; i < 30; i++) {
  bars += await c.ev(
    `(()=>{const e=document.querySelector('.nav-list');return +(e.scrollHeight>e.clientHeight||e.scrollWidth>e.clientWidth)})()`,
  );
  await sleep(15);
}
ok('no scrollbars flash', bars === 0, bars);
await sleep(700);
ok(
  'drop rests on Settings',
  await c.ev(
    `(()=>{const d=document.querySelector('nav .flow-drop').getBoundingClientRect(),s=document.querySelector('nav [aria-current=page]').getBoundingClientRect();return Math.abs(d.y-s.y)<1&&Math.abs(d.x-s.x)<1&&Math.abs(d.width-s.width)<1})()`,
  ),
);
finish(c);
