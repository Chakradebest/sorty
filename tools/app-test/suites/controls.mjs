import fs from 'node:fs';
import { connect, finish, ok, SHOTS, sleep } from '../harness.mjs';

const c = await connect();
const theme = process.argv[3] ?? 'light';
await c
  .ev(`localStorage.setItem('sorty.appearance','{"theme":"${theme}"}');location.reload()`)
  .catch(() => {});
await sleep(2500);
const mouse = (type, [x, y], b = 0) =>
  c.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: b || type !== 'mouseMoved' ? 'left' : 'none',
    buttons: b,
    clickCount: 1,
  });
const nav = (n) =>
  c.ev(
    `(()=>{const b=[...document.querySelectorAll('nav [data-flow]')].find(b=>b.innerText.trim().startsWith('${n}'));const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
const clip = async (f, x, y, w, h) => {
  const r = await c.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x, y, width: w, height: h, scale: 1 },
  });
  fs.writeFileSync(SHOTS + f, Buffer.from(r.data, 'base64'));
};
const dropAt = () =>
  c.ev(
    `(()=>{const d=document.querySelector('nav .flow-drop').getBoundingClientRect(),s=document.querySelector('nav [aria-current=page]').getBoundingClientRect();return [Math.round(d.y-s.y),Math.round(d.height-s.height),document.querySelector('nav .flow-drop').dataset.lifted]})()`,
  );
ok('drop rests on the folder', JSON.stringify(await dropAt()) === '[0,0,"false"]', await dropAt());
await clip('c0.png', 0, 0, 260, 780);
const s = await nav('Settings');
await mouse('mousePressed', s, 1);
await mouse('mouseReleased', s, 0);
await sleep(90);
await clip('c1.png', 0, 0, 260, 780);
await sleep(60);
await clip('c2.png', 0, 0, 260, 780);
await sleep(1300);
ok('drop reached Settings', JSON.stringify(await dropAt()) === '[0,0,"false"]', await dropAt());
await c.shot('c3.png');
// slide along the sidebar
const h = await nav('Later');
await mouse('mousePressed', s, 1);
for (let i = 1; i <= 16; i++) {
  await mouse('mouseMoved', [s[0], s[1] + ((h[1] - s[1]) * i) / 16], 1);
  await sleep(14);
}
await sleep(250);
await clip('c4.png', 0, 0, 260, 780);
await mouse('mouseReleased', h, 0);
await sleep(1300);
ok(
  'sliding opens that tab',
  await c.ev(
    `document.querySelector('nav [aria-current=page]').innerText.trim().startsWith('Later')`,
  ),
);
ok('drop rests there', JSON.stringify(await dropAt()) === '[0,0,"false"]', await dropAt());
await mouse('mousePressed', s, 1);
await mouse('mouseReleased', s, 0);
await sleep(1300);
const sw = (i) =>
  c.ev(
    `(()=>{const s=document.querySelectorAll('[role=switch]')[${i}];s.scrollIntoView({block:'center'});const t=s.querySelector('.glass-knob');const b=s.getBoundingClientRect(),k=t.getBoundingClientRect();return {on:s.ariaChecked==='true',b:[b.x,b.y,b.width,b.height],inside:k.x>=b.x-0.6&&k.right<=b.right+0.6,mid:[b.x+b.width/2,b.y+b.height/2]}})()`,
  );
await sleep(300);
const n = await c.ev(`document.querySelectorAll('[role=switch]').length`);
console.log(n, 'switches');
{
  const t = () =>
    c.ev(
      `[document.documentElement.dataset.surface,document.querySelector('[role=switch]').ariaChecked].join()`,
    );
  await c.click(`document.querySelector('[role=switch]')`);
  await sleep(500);
  const off = await t();
  await c.click(`document.querySelector('[role=switch]')`);
  await sleep(900);
  const on = await t(),
    a = await sw(0);
  ok('Transparency off and on again', off === 'solid,false' && on === 'glass,true' && a.inside, [
    off,
    on,
    a,
  ]);
}
for (let i = 1; i < n; i++) {
  const a = await sw(i);
  await mouse('mousePressed', a.mid, 1);
  if (i === 2) {
    await sleep(260);
    await clip('c5.png', a.b[0] - 90, a.b[1] - 30, 180, 90);
  }
  await mouse('mouseReleased', a.mid, 0);
  await sleep(900);
  const b = await sw(i);
  ok(`switch ${i} toggles by click, knob inside`, b.on !== a.on && b.inside && a.inside, [a, b]);
  const from = [b.b[0] + (b.on ? b.b[2] - 18 : 18), b.mid[1]],
    to = [b.b[0] + (b.on ? 16 : b.b[2] - 16), b.mid[1]];
  await mouse('mousePressed', from, 1);
  for (let k = 1; k <= 8; k++) {
    await mouse('mouseMoved', [from[0] + ((to[0] - from[0]) * k) / 8, from[1]], 1);
    await sleep(12);
  }
  await mouse('mouseReleased', to, 0);
  await sleep(900);
  const d = await sw(i);
  ok(`switch ${i} drags back`, d.on === a.on && d.inside, [b, d]);
}
const seg = async (t) => {
  const p = await c.ev(
    `(()=>{const l=[...document.querySelectorAll('.segment')].find(l=>l.innerText==='${t}');l.scrollIntoView({block:'center'});const r=l.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
  await mouse('mousePressed', p, 1);
  await mouse('mouseReleased', p, 0);
  await sleep(1000);
  return c.ev(`localStorage.getItem('sorty.appearance')`);
};
ok('segment Crystal', JSON.parse(await seg('Crystal')).glass.refraction === 100);
ok('segment Tinted', JSON.parse(await seg('Tinted')).clarity === 'tinted');
await c.shot('c6.png');
finish(c);
