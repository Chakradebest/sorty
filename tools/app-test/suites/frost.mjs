import { connect, finish, ok, sleep } from '../harness.mjs';

const c = await connect();
const pref = () => c.ev(`JSON.parse(localStorage.getItem('sorty.appearance'))`);
await c
  .ev(
    `localStorage.setItem('sorty.appearance','{"theme":"dark","backdrop":"wallpaper","seeThrough":70}');location.reload()`,
  )
  .catch(() => {});
await sleep(2600);
const go = async (n) => {
  await c.click(
    `[...document.querySelectorAll('nav [data-flow]')].find(b=>b.innerText.trim().startsWith('${n}'))`,
  );
  await sleep(1200);
};
const press = async (t) => {
  await c.click(
    `[...document.querySelectorAll('main button, .page button')].find(b=>b.innerText.trim()==='${t}')`,
  );
  await sleep(500);
};
await go('Settings');
await press('Choose');
const names = await c.ev(
  `[...document.querySelectorAll('[role=slider]')].map(s=>document.getElementById(s.getAttribute('aria-labelledby')||s.closest('[aria-labelledby]')?.getAttribute('aria-labelledby'))?.innerText)`,
);
console.log(names.join(' | '));
const key = async (name, k) => {
  const code = { End: 35, Home: 36 }[k];
  await c.ev(
    `(()=>{const s=[...document.querySelectorAll('[role=slider]')].filter(s=>document.getElementById(s.getAttribute('aria-labelledby')||s.closest('[aria-labelledby]')?.getAttribute('aria-labelledby'))?.innerText==='${name}')[0];s.scrollIntoView({block:'center'});s.focus()})()`,
  );
  for (const type of ['keyDown', 'keyUp'])
    await c.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code });
  await sleep(250);
};
const parts = {
  sidebar: 'Sidebar',
  bar: 'Button bars',
  pockets: 'Folder pockets',
  details: 'Details',
  menus: 'Menus and tips',
  dialogs: 'Dialogs',
  messages: 'Messages',
  controls: 'Buttons, switches and sliders',
  window: 'Window background',
};
for (const [p, n] of Object.entries(parts)) {
  await key(n, 'End');
  const f = (await pref()).frosts;
  ok(`${n} alone`, f[p] === 100, f);
}
const side = () =>
  c.ev(
    `document.querySelector('.app-sidebar').style.getPropertyValue('--frost')+' '+getComputedStyle(document.querySelector('.app-sidebar')).backdropFilter`,
  );
ok('sidebar is blurred', (await side()).includes('blur(24px)'), await side());
await key('Sidebar', 'Home');
await key('Window background', 'Home');
ok('zero is clear', (await side()).startsWith('0 blur(0px)'), await side());
await c.shot('f1.png');
await key('Frost', 'End');
ok('Frost sets all', Object.keys((await pref()).frosts).length === 0);
await c
  .ev(
    `localStorage.setItem('sorty.appearance','{"theme":"dark","backdrop":"wallpaper","seeThrough":70,"frosts":{"sidebar":100,"bar":80,"details":0,"pockets":0,"window":0}}');location.reload()`,
  )
  .catch(() => {});
await sleep(2600);
await c.shot('f2.png');
finish(c);
