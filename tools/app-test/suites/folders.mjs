import { connect, finish, ok, sleep, until } from '../harness.mjs';

const c = await connect();

await c
  .ev(`localStorage.setItem('sorty.appearance','{"theme":"dark"}');location.reload()`)
  .catch(() => {});
await sleep(2800);
const strip = () =>
  c.ev(
    `[...document.querySelectorAll('[aria-label="Folders in here"] li')].map(l=>l.innerText.replace(/\\s+/g,' '))`,
  );
ok(
  'six folders with sizes',
  await until(async () => {
    const s = await strip();
    return s.length === 6 && s.every((t) => /(KB|MB|bytes)/.test(t));
  }),
  await strip(),
);
console.log((await strip()).join(' | '));
await c.shot('i1.png');
const click = async (n) => {
  await c.click(`document.querySelector('[aria-label="${n}"]')`);
  await sleep(900);
};
await click('Open Projects');
ok('opened Projects', (await c.ev(`document.querySelector('h1').innerText`)) === 'Projects');
ok('shows what is inside', (await strip()).length === 2, await strip());
await c.shot('i2.png');
await c.click(`[...document.querySelectorAll('.segment')].find(l=>l.innerText==='List')`);
await sleep(1100);
await c.shot('i3.png');
const rows = () =>
  c.ev(`[...document.querySelectorAll('[role=option]')].map(r=>r.innerText.replace(/\\s+/g,' '))`);
console.log((await rows()).join(' | '));
await c.click(`document.querySelector('[aria-label^="Back to"]')`);
await sleep(1100);
ok('back at the top', (await rows()).length > 18, await rows());
await c
  .ev(
    `localStorage.setItem('sorty.appearance',JSON.stringify({...JSON.parse(localStorage.getItem('sorty.appearance')),listSort:'size',listGroup:'kind'}));location.reload()`,
  )
  .catch(() => {});
await sleep(2800);
await c.shot('i4.png');
console.log((await rows()).slice(0, 12).join(' | '));
finish(c);
