import { connect, finish, ok, sleep } from '../harness.mjs';

const c = await connect();
await c
  .ev(`localStorage.setItem('sorty.appearance','{"theme":"dark"}');location.reload()`)
  .catch(() => {});
await sleep(2500);
const at = await c.ev(
  `(()=>{const r=document.querySelector('[data-card]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/3]})()`,
);
const run = async (name, css) => {
  await c.ev(
    `(()=>{let s=document.getElementById('abl');if(!s){s=document.createElement('style');s.id='abl';document.head.append(s)}s.textContent=${JSON.stringify(css)};window.__f=[];let l=0;window.__on=true;const t=n=>{if(l)__f.push(n-l);l=n;if(__on)requestAnimationFrame(t)};requestAnimationFrame(t)})()`,
  );
  await sleep(150);
  const m = (type, x, b) =>
    c.send('Input.dispatchMouseEvent', {
      type,
      x,
      y: at[1],
      button: 'left',
      buttons: b,
      clickCount: 1,
    });
  await m('mousePressed', at[0], 1);
  for (let i = 0; i < 150; i++) {
    await m('mouseMoved', at[0] + Math.sin(i / 12) * 70, 1);
    await sleep(5);
  }
  await m('mouseMoved', at[0], 1);
  await m('mouseReleased', at[0], 0);
  const f = (await c.ev(`(__on=false,__f)`)).sort((a, b) => a - b);
  console.log(
    name.padEnd(26),
    'median',
    f[f.length >> 1].toFixed(1),
    'p95',
    f[Math.floor(f.length * 0.95)].toFixed(1),
    'p99',
    f[Math.floor(f.length * 0.99)].toFixed(1),
  );
  await sleep(500);
  return { median: f[f.length >> 1], worst: f.at(-1) };
};
await run('warm-up', '');
await run('dragging a photo', '');
const times = await run('the same again', '');
ok('drags without stutter', times.median < 9, times);
finish(c);
