// Draws every app icon as an SVG. Run `npm run icons` after changing one.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 1024;
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'assets', 'icons');

/** A squircle: its curve starts gradually, unlike a rounded rectangle's. */
function squircle(inset) {
  const half = SIZE / 2 - inset;
  const points = [];
  for (let step = 0; step < 120; step++) {
    const angle = (step / 120) * 2 * Math.PI;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const x = SIZE / 2 + half * Math.sign(c) * Math.abs(c) ** (2 / 5);
    const y = SIZE / 2 + half * Math.sign(s) * Math.abs(s) ** (2 / 5);
    points.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${points.join('L')}Z`;
}

const gradient = (id, top, bottom, extra = '') =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1" ${extra}><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
const shadow = (id, dy, blur, opacity) =>
  `<filter id="${id}" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="${dy}" stdDeviation="${blur}" flood-color="#000" flood-opacity="${opacity}"/></filter>`;
const rect = (x, y, w, h, r, fill, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const circle = (x, y, r, fill, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, color, width, extra = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

/** The tile everything sits on, lit from above. */
function tile([top, bottom], defs, content, rim = 0.35) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${gradient('tile', top, bottom)}${gradient('rim', `rgba(255,255,255,${rim})`, 'rgba(255,255,255,0.04)')}<clipPath id="clip"><path d="${squircle(40)}"/></clipPath>${shadow('soft', 18, 22, 0.3)}${shadow('low', 8, 10, 0.25)}${defs}</defs><path d="${squircle(40)}" fill="url(#tile)"/><g clip-path="url(#clip)">${content}</g><path d="${squircle(44)}" fill="none" stroke="url(#rim)" stroke-width="8"/></svg>\n`;
}

/**
 * The mark: one thing, two outcomes. A single tile, cut in two by an S, with the
 * halves sliding apart.
 */
const CUT = 'C560 304 372 336 392 432C408 512 616 512 632 592C652 688 464 720 356 788';
const CUT_BACK = 'C464 720 652 688 632 592C616 512 408 512 392 432C372 336 560 304 668 236';
const LEFT = `M668 236H386C288 236 236 288 236 386V638C236 736 288 788 386 788H356${CUT_BACK}Z`;
const RIGHT = `M668 236${CUT}H638C736 788 788 736 788 638V386C788 288 736 236 638 236Z`;
const APART = 22;
const left = (fill, extra = '') =>
  `<path transform="translate(${-APART} 0)" d="${LEFT}" fill="${fill}" stroke-linejoin="round" ${extra}/>`;
const right = (fill, extra = '') =>
  `<path transform="translate(${APART} 0)" d="${RIGHT}" fill="${fill}" stroke-linejoin="round" ${extra}/>`;

const icons = {
  sorty: [
    'Sorty',
    tile(
      ['#12496b', '#051a2b'],
      gradient('a', '#8be9e4', '#2193c4') +
        gradient('b', '#ffffff', '#cfe2f0') +
        gradient('shine', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0)'),
      `<g filter="url(#soft)">${left('url(#a)')}${right('url(#b)')}</g>${left('none', 'stroke="url(#shine)" stroke-width="7"')}${right('none', 'stroke="url(#shine)" stroke-width="7"')}`,
    ),
  ],
  glass: [
    'Clear Glass',
    tile(
      ['#bfe3ee', '#f6e7c9'],
      gradient('g', 'rgba(255,255,255,0.58)', 'rgba(255,255,255,0.16)') +
        gradient('r', 'rgba(255,255,255,1)', 'rgba(255,255,255,0.45)') +
        gradient('h1', '#7fb6b5', '#5c9a9b') +
        gradient('h2', '#2f7476', '#1f5a60') +
        gradient('h3', '#123f48', '#0b2a33'),
      `${circle(660, 372, 118, '#fff6df')}${path('M0 560c150-120 280-130 420-40s320 60 604-110V1024H0Z', 'url(#h1)')}${path('M0 700c190-110 330-60 500 0s330 30 524-90V1024H0Z', 'url(#h2)')}${path('M0 850c220-90 420-60 600-20s300 10 424-50V1024H0Z', 'url(#h3)')}
      <g filter="url(#low)">${left('url(#g)')}${right('url(#g)')}</g>${left('none', 'stroke="url(#r)" stroke-width="10"')}${right('none', 'stroke="url(#r)" stroke-width="10"')}`,
      0.6,
    ),
  ],
  onyx: [
    'Onyx',
    tile(
      ['#222327', '#070709'],
      gradient('a', '#1f2024', '#0c0c0e') +
        gradient('b', '#6a6d76', '#26282d') +
        gradient('e', 'rgba(255,255,255,0.7)', 'rgba(255,255,255,0.05)'),
      `<g filter="url(#soft)">${left('url(#a)')}${right('url(#b)')}</g>${left('none', 'stroke="url(#e)" stroke-width="5"')}${right('none', 'stroke="url(#e)" stroke-width="5"')}`,
      0.22,
    ),
  ],
  dots: [
    'Dot Matrix',
    tile(
      ['#f4f4f2', '#dededb'],
      '',
      (() => {
        const rows = [
          '..#####..',
          '.#######.',
          '###...###',
          '###......',
          '########.',
          '.########',
          '......###',
          '###...###',
          '.#######.',
          '..#####..',
        ];
        return rows
          .flatMap((row, y) =>
            [...row].map((cell, x) => {
              const signal = x === 7 && y === 3;
              return circle(
                232 + x * 70,
                197 + y * 70,
                28,
                signal ? '#d3222a' : cell === '#' ? '#151516' : '#c9c9c5',
              );
            }),
          )
          .join('');
      })(),
      0.7,
    ),
  ],
  geo: [
    'Four Shapes',
    tile(
      ['#ffffff', '#eceef2'],
      '',
      `${path('M500 224V500H224A276 276 0 0 1 500 224Z', '#1f6f5c')}${circle(662, 362, 138, '#f2b233')}${path('M224 524H500V800A276 276 0 0 1 224 524Z', '#ef6a4c')}${path('M524 524H800V800A276 276 0 0 1 524 524Z', '#27418c')}`,
      0.8,
    ),
  ],
  paper: [
    'Cut Paper',
    tile(
      ['#f4ede0', '#e6dac5'],
      shadow('p1', 10, 8, 0.28) + shadow('p2', 20, 14, 0.3),
      `<g filter="url(#p1)" transform="translate(-22 26)">${left('#e0a03c')}${right('#2f6f73')}</g><g filter="url(#p1)" transform="translate(-10 10)">${left('#d9643f')}${right('#5a9c8e')}</g><g filter="url(#p2)">${left('#a83a2d')}${right('#f9f4ea')}</g>`,
      0.6,
    ),
  ],
  blueprint: [
    'Blueprint',
    tile(
      ['#1d4fa3', '#143b80'],
      '',
      `${Array.from({ length: 17 }, (_, i) => `<path d="M${64 * i} 0V1024M0 ${64 * i}H1024" stroke="#fff" stroke-opacity="${i % 4 === 0 ? 0.2 : 0.09}" stroke-width="3"/>`).join('')}
      <g fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="5" stroke-dasharray="20 16">${circle(512, 512, 390, 'none')}${path('M216 128V896M808 128V896M128 236H896M128 788H896', 'none')}</g>
      ${left('none', 'stroke="#fff" stroke-width="16"')}${right('rgba(255,255,255,0.16)', 'stroke="#fff" stroke-width="16"')}${[
        [392, 432],
        [632, 592],
        [668, 236],
        [356, 788],
      ]
        .map(([x, y]) =>
          rect(x - 13, y - 13, 26, 26, 2, '#1d4fa3', 'stroke="#fff" stroke-width="7"'),
        )
        .join('')}`,
      0.25,
    ),
  ],
  // Kids
  crayon: [
    'Crayon',
    tile(
      ['#fffdf6', '#f7efdd'],
      '<filter id="wax" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="16"/></filter><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3.4 2.7"/><feComposite operator="in" in="SourceGraphic"/></filter>',
      `<g filter="url(#grain)"><g filter="url(#wax)">${line('M716 300C640 214 372 214 352 366c-18 142 350 122 336 286-14 166-300 176-392 58', '#e4412f', 100)}${line('M196 846c110-34 220 24 330-8s190-20 300-2', '#2f7fd8', 44)}${line('M786 164v90M741 209h90M754 177l64 64M818 177l-64 64', '#f2b41e', 26)}</g></g>`,
      0.6,
    ),
  ],
  rocket: [
    'Rocket',
    tile(
      ['#3a4cc0', '#171a5c'],
      gradient('body', '#ffffff', '#d5daf2') + gradient('fire', '#ffd84f', '#f2542d'),
      `${[
        [226, 270, 11],
        [800, 330, 13],
        [262, 600, 8],
        [806, 690, 9],
        [330, 176, 7],
        [690, 180, 8],
      ]
        .map(([x, y, r]) => circle(x, y, r, '#fff', 'opacity="0.85"'))
        .join(
          '',
        )}${circle(214, 844, 170, '#f5a7c5')}${circle(168, 800, 32, '#e487ab')}${circle(268, 772, 20, '#e487ab')}
      <g transform="rotate(32 512 512)">${path('M446 700c-34 60-10 130 66 214 76-84 100-154 66-214Z', 'url(#fire)')}${path('M478 700c-16 40-6 84 34 134 40-50 50-94 34-134Z', '#fff3b8')}${path('M400 540c-76 34-104 92-96 178l112-50ZM624 540c76 34 104 92 96 178l-112-50Z', '#ef4f4a')}
      <g filter="url(#low)">${path('M512 146c96 84 134 190 134 304 0 96-22 178-54 252H432c-32-74-54-156-54-252 0-114 38-220 134-304Z', 'url(#body)')}</g>${path('M512 146c52 46 87 98 108 154H404c21-56 56-108 108-154Z', '#ef4f4a')}${circle(512, 428, 72, '#2b3595')}${circle(512, 428, 50, '#7fd3f7')}${path('M478 412a44 44 0 0 1 40-26', 'none', 'stroke="#fff" stroke-width="12" stroke-linecap="round"')}</g>`,
    ),
  ],
  // Teens
  chrome: [
    'Liquid Chrome',
    tile(
      ['#16161c', '#050507'],
      '<linearGradient id="m" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.2" stop-color="#c3cbdb"/><stop offset="0.38" stop-color="#474f63"/><stop offset="0.47" stop-color="#161a24"/><stop offset="0.55" stop-color="#e9eef8"/><stop offset="0.74" stop-color="#8d98b0"/><stop offset="0.88" stop-color="#d6c5f2"/><stop offset="1" stop-color="#5b6076"/></linearGradient>' +
        gradient('ml', '#ffffff', '#6d7690'),
      `<g filter="url(#soft)">${line('M700 318C640 226 392 222 372 356c-20 138 306 134 292 280-12 134-268 148-344 34', 'url(#m)', 150)}</g>${line('M684 292C614 212 410 214 380 330', 'url(#ml)', 14, 'opacity="0.9"')}${line('M400 470c70 44 200 58 220 150', '#fff', 10, 'opacity="0.75"')}
      ${path('M772 196c8 52 22 66 74 74-52 8-66 22-74 74-8-52-22-66-74-74 52-8 66-22 74-74Z', '#fff')}${path('M262 712c5 32 14 41 46 46-32 5-41 14-46 46-5-32-14-41-46-46 32-5 41-14 46-46Z', '#fff')}`,
      0.3,
    ),
  ],
  sticker: [
    'Sticker',
    tile(
      ['#ff5fa2', '#e42f7f'],
      gradient('peel', '#ffffff', '#c9ced8'),
      `${Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => circle(90 + x * 150 + (y % 2) * 75, 80 + y * 150, 15, '#fff', 'opacity="0.22"')).join('')).join('')}
      <g transform="rotate(-9 512 512)"><g filter="url(#soft)">${path('M330 206h364c84 0 124 40 124 124v232L562 818H330c-84 0-124-40-124-124V330c0-84 40-124 124-124Z', '#fff')}</g>${path('M338 246h348c64 0 92 28 92 92v210L548 778H338c-64 0-92-28-92-92V338c0-64 28-92 92-92Z', '#c6f135')}
      ${path('M562 818c14-60 10-110-2-150 60 14 150 0 258-106Z', 'url(#peel)', 'filter="url(#low)"')}${circle(420, 446, 40, '#17181c')}${path('M556 446q44-52 88 0', 'none', 'stroke="#17181c" stroke-width="30" stroke-linecap="round"')}${path('M392 548c50 100 170 96 214 20', 'none', 'stroke="#17181c" stroke-width="32" stroke-linecap="round"')}</g>`,
    ),
  ],
  cassette: [
    'Mixtape',
    tile(
      ['#f6cf4b', '#ee8f35'],
      gradient('shell', '#3a3550', '#1d1a2c'),
      `<g filter="url(#soft)" transform="rotate(-7 512 512)">${rect(168, 272, 688, 480, 52, 'url(#shell)')}${rect(222, 322, 580, 268, 28, '#fbf3df')}${rect(222, 322, 580, 40, 0, '#ef4f6b', 'clip-path="inset(0 round 28px 28px 0 0)"')}${rect(222, 362, 580, 26, 0, '#f79a4b')}${rect(222, 388, 580, 26, 0, '#35b3a8')}
      ${rect(330, 446, 364, 116, 58, '#2a263c')}${circle(394, 504, 42, '#fbf3df')}${circle(630, 504, 42, '#fbf3df')}${[394, 630].map((x) => [0, 60, 120].map((a) => rect(x - 7, 470, 14, 68, 4, '#2a263c', `transform="rotate(${a} ${x} 504)"`)).join('')).join('')}${rect(458, 474, 108, 60, 10, '#b98b5e')}
      ${path('M342 752l34-112h272l34 112Z', '#4b4566')}${circle(430, 702, 15, '#1d1a2c')}${circle(594, 702, 15, '#1d1a2c')}${[206, 818].map((x) => circle(x, 306, 9, '#6a6488') + circle(x, 716, 9, '#6a6488')).join('')}</g>`,
    ),
  ],
  holo: [
    'Holo Card',
    tile(
      ['#20123f', '#0a0618'],
      '<linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ef6e4"/><stop offset="0.22" stop-color="#9db7ff"/><stop offset="0.42" stop-color="#f6a6ff"/><stop offset="0.6" stop-color="#ffd3a5"/><stop offset="0.78" stop-color="#a6ffcb"/><stop offset="1" stop-color="#8fa8ff"/></linearGradient><clipPath id="in"><rect x="330" y="218" width="364" height="588" rx="30"/></clipPath>',
      `<g transform="rotate(11 512 512)"><g filter="url(#soft)">${rect(296, 184, 432, 656, 52, '#fdfcff')}</g>${rect(330, 218, 364, 588, 30, 'url(#foil)')}<g clip-path="url(#in)" opacity="0.4">${Array.from({ length: 9 }, (_, i) => path(`M${180 + i * 90} 180l-160 700`, 'none', `stroke="#fff" stroke-width="${i % 2 ? 10 : 30}"`)).join('')}</g>
      <g transform="translate(512 500) scale(0.42) translate(-512 -512)">${left('#2a1656')}${right('#2a1656')}</g>${rect(400, 690, 224, 26, 13, '#2a1656')}${rect(442, 734, 140, 20, 10, '#2a1656', 'opacity="0.55"')}</g>`,
    ),
  ],
  pixel: [
    'Pixel',
    tile(
      ['#16213e', '#0a1024'],
      '',
      (() => {
        const rows = [
          '.aaaaaaabbb.',
          'aaaaaa.bbbbb',
          'aaaa..bbbbbb',
          'aaa..bbbbbbb',
          'aaa..bbbbbbb',
          'aaaa....bbbb',
          'aaaaaaa..bbb',
          'aaaaaaa..bbb',
          'aaaaaa..bbbb',
          'aaaaa.bbbbbb',
          '.aaa.bbbbbb.',
        ];
        const colors = { a: ['#35d6b5', '#22a78d'], b: ['#ff5f86', '#d63f68'] };
        const cell = 54;
        const at = (row, x, y) => rows[y]?.[x] === row;
        return `<g shape-rendering="crispEdges">${rows
          .flatMap((row, y) =>
            [...row].map((key, x) => {
              if (!colors[key]) return '';
              const shade = at(key, x, y + 1) ? 0 : 1;
              return (
                rect(188 + x * cell, 215 + y * cell, cell, cell, 0, colors[key][shade]) +
                (at(key, x, y - 1)
                  ? ''
                  : rect(188 + x * cell, 215 + y * cell, cell, 12, 0, '#fff', 'opacity="0.45"'))
              );
            }),
          )
          .join('')}</g>`;
      })(),
    ),
  ],
  // Twenties
  vinyl: [
    'Vinyl',
    tile(
      ['#d8cbb8', '#a8937a'],
      '<radialGradient id="disc"><stop offset="0" stop-color="#3a3a3f"/><stop offset="0.7" stop-color="#17171a"/><stop offset="1" stop-color="#26262b"/></radialGradient>',
      `<g filter="url(#soft)">${circle(610, 512, 268, 'url(#disc)')}</g>${[238, 206, 174, 142].map((r) => circle(610, 512, r, 'none', 'stroke="#fff" stroke-opacity="0.09" stroke-width="4"')).join('')}${path('M610 512 790 322a262 262 0 0 1 60 88Z', '#fff', 'opacity="0.13"')}${circle(610, 512, 92, '#e2674a')}${circle(610, 512, 15, '#d8cbb8')}
      <g filter="url(#soft)">${rect(176, 256, 440, 512, 16, '#22484d')}</g>${circle(396, 470, 122, '#f0b04f')}${path('M176 560c90-50 170-40 240 0s140 40 200 6v186a16 16 0 0 1-16 16H192a16 16 0 0 1-16-16Z', '#e2674a')}${path('M176 640c80-40 160-30 230 6s140 36 210 6v100a16 16 0 0 1-16 16H192a16 16 0 0 1-16-16Z', '#f3e3c8')}`,
    ),
  ],
  // Work
  tabs: [
    'Index Tabs',
    tile(
      ['#eef0f3', '#cdd2da'],
      gradient('page', '#ffffff', '#f2f4f7'),
      `<g filter="url(#low)">${path('M286 232h150a24 24 0 0 1 24 24v60H262v-60a24 24 0 0 1 24-24Z', '#c0392f')}${path('M438 250h150a24 24 0 0 1 24 24v60H414v-60a24 24 0 0 1 24-24Z', '#d99a2b')}${path('M590 268h150a24 24 0 0 1 24 24v60H566v-60a24 24 0 0 1 24-24Z', '#24507f')}</g>
      <g filter="url(#soft)">${rect(232, 306, 560, 496, 36, 'url(#page)')}</g>${rect(296, 388, 300, 32, 16, '#1d2734')}${[468, 528, 588, 648].map((y, i) => rect(296, y, [432, 380, 416, 250][i], 20, 10, '#c3cad4')).join('')}${circle(706, 712, 46, '#24507f')}${line('M686 713l14 15 28-32', '#fff', 13)}`,
      0.8,
    ),
  ],
  titanium: [
    'Titanium',
    tile(
      ['#c9c6c1', '#7d7a76'],
      `<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f0ec"/><stop offset="0.45" stop-color="#a5a29d"/><stop offset="0.55" stop-color="#c6c3be"/><stop offset="1" stop-color="#6d6a66"/></linearGradient><filter id="brush" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.5" numOctaves="2" seed="5"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.9 -0.32"/></filter>` +
        gradient('in', 'rgba(0,0,0,0.55)', 'rgba(255,255,255,0.75)'),
      `<rect width="${SIZE}" height="${SIZE}" filter="url(#brush)" opacity="0.5"/>${left('#6f6c68')}${right('url(#t)')}${left('none', 'stroke="url(#in)" stroke-width="8"')}${right('none', 'stroke="#fff" stroke-opacity="0.55" stroke-width="5"')}`,
      0.8,
    ),
  ],
  // Timeless
  pen: [
    'Fountain Pen',
    tile(
      ['#2c4a3e', '#12241d'],
      gradient('gold', '#f3d88f', '#b5852f') +
        gradient('barrel', '#2a2a2e', '#0f0f11', 'gradientTransform="rotate(-90 0.5 0.5)"'),
      `${line('M186 798c90-70 150 40 230-20s70-60 130-30', '#f1e6cc', 20)}<g transform="rotate(45 512 512)" filter="url(#soft)">${rect(444, 40, 136, 420, 40, 'url(#barrel)')}${rect(436, 448, 152, 34, 10, 'url(#gold)')}${path('M452 482h120l18 76c-6 96-40 176-78 246-38-70-72-150-78-246Z', 'url(#gold)')}${line('M512 600v196', '#6e4d14', 9)}${circle(512, 590, 19, '#6e4d14')}${rect(466, 70, 14, 360, 7, '#fff', 'opacity="0.16"')}</g>`,
    ),
  ],
  letter: [
    'Sealed Letter',
    tile(
      ['#8fa3b8', '#4d6279'],
      gradient('env', '#fdf8ec', '#eadfc8') +
        gradient('flap', '#fffdf6', '#efe5d0') +
        '<radialGradient id="wax" cx="0.38" cy="0.32"><stop offset="0" stop-color="#d9463f"/><stop offset="1" stop-color="#8c1d1c"/></radialGradient>',
      `<g filter="url(#soft)">${rect(186, 296, 652, 448, 34, 'url(#env)')}</g>${line('M206 726l236-214M818 726 582 512', '#d8c9aa', 9)}<g filter="url(#low)">${path('M190 316c0-12 10-20 24-20h596c14 0 24 8 24 20L560 548c-30 24-66 24-96 0Z', 'url(#flap)')}</g>
      <g filter="url(#low)">${path('M512 446c26-12 46 0 60 14 24 2 40 20 40 44 14 20 12 44-6 60-2 26-22 42-46 42-20 16-46 16-64 0-26 0-44-16-46-42-18-16-20-40-6-60 0-24 16-42 40-44 6-6 16-10 28-14Z', 'url(#wax)')}</g><g transform="translate(518 528) scale(0.17) translate(-512 -512)">${left('#f1b0a4')}${right('#f1b0a4')}</g>`,
    ),
  ],
  compass: [
    'Compass',
    tile(
      ['#7a4a2b', '#3a1f10'],
      gradient('brass', '#f0d08a', '#a87830') +
        '<radialGradient id="face"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#eadfc6"/></radialGradient>',
      `<g filter="url(#soft)">${circle(512, 512, 326, 'url(#brass)')}</g>${circle(512, 512, 272, 'url(#face)', 'stroke="#8a5f22" stroke-width="8"')}${Array.from({ length: 24 }, (_, i) => rect(508, 256, 8, i % 6 === 0 ? 48 : 22, 4, '#6b5333', `transform="rotate(${i * 15} 512 512)"`)).join('')}
      <g transform="rotate(38 512 512)" filter="url(#low)">${path('M512 286l58 226H454Z', '#b5342c')}${path('M512 738l58-226H454Z', '#27394d')}</g>${circle(512, 512, 30, 'url(#brass)', 'stroke="#8a5f22" stroke-width="5"')}`,
    ),
  ],
  // Signature
  tray: [
    'Tray',
    tile(
      ['#eef1f5', '#c7ced8'],
      gradient('box', '#3b4350', '#20252e') + gradient('paper', '#ffffff', '#edf1f6'),
      `<g filter="url(#low)">${rect(352, 214, 320, 420, 44, 'url(#paper)')}</g>${rect(412, 292, 200, 28, 14, '#c3ccd8')}${rect(412, 350, 140, 28, 14, '#d8dee7')}
      <g filter="url(#soft)">${path('M208 536h150c22 0 34 14 42 32l16 38c8 18 22 30 44 30h104c22 0 36-12 44-30l16-38c8-18 20-32 42-32h150v168c0 58-46 104-104 104H312c-58 0-104-46-104-104Z', 'url(#box)')}</g>`,
    ),
  ],
  drawer: [
    'Cabinet',
    tile(
      ['#7d8b80', '#3f4b43'],
      gradient('metal', '#dfe5df', '#aab5ac') + gradient('open', '#f3f6f3', '#c3ccc5'),
      `<g filter="url(#soft)">${rect(262, 196, 500, 632, 44, 'url(#metal)')}</g>${rect(296, 232, 432, 168, 24, '#c9d2cb')}${rect(436, 296, 152, 36, 18, '#6b786f')}
      ${rect(296, 624, 432, 168, 24, '#b7c2b9')}${rect(436, 690, 152, 36, 18, '#6b786f')}
      ${rect(322, 398, 300, 90, 14, '#e9c46a')}${rect(352, 384, 300, 100, 14, '#ffffff')}
      <g filter="url(#low)">${rect(236, 440, 552, 176, 28, 'url(#open)')}</g>${rect(436, 510, 152, 36, 18, '#55625a')}`,
    ),
  ],
  folder: [
    'Folder',
    tile(
      ['#f7f3ea', '#ddd3bf'],
      gradient('f1', '#c98f3d', '#a86f24') + gradient('f2', '#f3c56f', '#dc9f3f'),
      `<g filter="url(#soft)">${path('M220 344a56 56 0 0 1 56-56h138c18 0 34 8 45 22l33 40h256a56 56 0 0 1 56 56v300a56 56 0 0 1-56 56H276a56 56 0 0 1-56-56Z', 'url(#f1)')}</g>
      ${rect(292, 372, 440, 240, 26, '#fffdf8')}${rect(220, 446, 584, 316, 56, 'url(#f2)')}${line('M430 600l58 58 108-122', '#fffaf0', 48)}`,
    ),
  ],
  // Materials
  // Playful
  blocks: [
    'Shape Sorter',
    tile(
      ['#fbe7c6', '#f0c98a'],
      gradient('wood', '#d79a55', '#b1722f'),
      `<g filter="url(#soft)">${rect(196, 452, 632, 360, 56, 'url(#wood)')}</g>${circle(326, 632, 74, '#7a4a1a')}${rect(442, 562, 140, 140, 18, '#7a4a1a')}${path('M698 554l82 146H616Z', '#7a4a1a', 'stroke="#7a4a1a" stroke-width="16" stroke-linejoin="round"')}
      <g filter="url(#low)">${circle(318, 330, 82, '#e4573d')}${path('M524 226l94 164H430Z', '#2f9e83', 'stroke="#2f9e83" stroke-width="26" stroke-linejoin="round"')}<g transform="rotate(14 716 330)">${rect(640, 254, 150, 150, 26, '#3b7dd8')}</g></g>`,
    ),
  ],
  bento: [
    'Bento',
    tile(
      ['#d9453b', '#8e1d1f'],
      gradient('lacquer', '#2d2326', '#140e10'),
      `<g filter="url(#soft)">${rect(196, 236, 632, 552, 84, 'url(#lacquer)')}</g>${rect(240, 280, 296, 220, 44, '#fbfaf5')}${circle(388, 390, 40, '#d8433a')}
      ${rect(572, 280, 212, 220, 44, '#f4b46a')}${[
        [630, 336],
        [716, 336],
        [630, 436],
        [716, 436],
      ]
        .map(([x, y]) => circle(x, y, 34, '#e87f4a') + circle(x, y, 13, '#fbd9b5'))
        .join('')}
      ${rect(240, 536, 212, 208, 44, '#7fae58')}${line('M290 690c10-60 40-90 110-104M330 700c0-40 20-70 70-80', '#cfe6a8', 18)}
      ${rect(488, 536, 296, 208, 44, '#fbfaf5')}${[546, 636, 726].map((x) => `${rect(x - 34, 578, 68, 124, 30, '#fff', 'stroke="#d9d6cb" stroke-width="6"')}${rect(x - 34, 616, 68, 46, 0, '#26352a')}`).join('')}`,
    ),
  ],
  raccoon: [
    'Raccoon',
    tile(
      ['#8fd3c1', '#3d9480'],
      gradient('fur', '#a9afb8', '#7d848f'),
      `<g filter="url(#soft)">${path('M262 250c60-20 130 14 172 62h156c42-48 112-82 172-62 26 60 14 132-14 176 24 44 36 92 36 140 0 142-122 236-272 236S240 708 240 566c0-48 12-96 36-140-28-44-40-116-14-176Z', 'url(#fur)')}</g>
      ${path('M296 288c34 2 68 24 92 52-32 16-58 40-78 68-18-36-24-82-14-120ZM728 288c-34 2-68 24-92 52 32 16 58 40 78 68 18-36 24-82 14-120Z', '#4b515b')}
      ${path('M512 420c60-34 150-30 216 28 20 44 30 84 28 122-74 34-156 24-206-36h-76c-50 60-132 70-206 36-2-38 8-78 28-122 66-58 156-62 216-28Z', '#33383f')}
      ${path('M512 420c46-26 110-30 166-8-50 2-96 24-126 64-12 14-28 22-40 22s-28-8-40-22c-30-40-76-62-126-64 56-22 120-18 166 8Z', '#eef1f4')}
      ${circle(396, 516, 38, '#fff')}${circle(628, 516, 38, '#fff')}${circle(404, 520, 22, '#15171b')}${circle(620, 520, 22, '#15171b')}${circle(411, 512, 8, '#fff')}${circle(627, 512, 8, '#fff')}
      ${path('M512 590c70 0 130 40 130 96 0 60-60 104-130 104s-130-44-130-104c0-56 60-96 130-96Z', '#eef1f4')}${path('M462 636c0-22 24-36 50-36s50 14 50 36-26 50-50 50-50-28-50-50Z', '#1d2025')}${line('M512 690v30m0 0c-14 18-38 18-50 4m50-4c14 18 38 18 50 4', '#1d2025', 14)}`,
    ),
  ],
  cat: [
    'Cat in a Box',
    tile(
      ['#ffd3b8', '#f59c7b'],
      gradient('box', '#cf9c63', '#a8743c') + gradient('fur', '#f4f0ea', '#dcd3c8'),
      `<g filter="url(#low)">${path('M330 250c40 8 84 40 110 78h144c26-38 70-70 110-78 16 50 14 104 0 146 14 30 20 62 20 96v110H310V492c0-34 6-66 20-96-14-42-16-96 0-146Z', 'url(#fur)')}</g>
      ${path('M352 292c24 10 46 28 62 50-22 10-40 24-54 42-10-30-12-62-8-92ZM672 292c-24 10-46 28-62 50 22 10 40 24 54 42 10-30 12-62 8-92Z', '#f2a7a0')}
      ${path('M440 328h144l-24 74h-22l-26-44-26 44h-22Z', '#e59a55')}
      ${path('M392 470q34-44 68 0q-34 40-68 0ZM564 470q34-44 68 0q-34 40-68 0Z', '#5f9a4c')}${rect(420, 446, 12, 44, 6, '#1c1a18')}${rect(592, 446, 12, 44, 6, '#1c1a18')}
      ${path('M490 520h44l-22 24Z', '#d9756c', 'stroke="#d9756c" stroke-width="10" stroke-linejoin="round"')}${line('M512 548c-10 22-34 24-46 10m46-10c10 22 34 24 46 10', '#6b5a4c', 10)}${line('M372 524l-84-14M372 548l-82 12M652 524l84-14M652 548l82 12', '#8d7c6d', 8)}
      <g filter="url(#soft)">${path('M196 580h632l-40 224a44 44 0 0 1-44 36H280a44 44 0 0 1-44-36Z', 'url(#box)')}</g>${path('M196 580h632l-10 58H206Z', '#e0b27a')}${rect(462, 580, 100, 124, 8, '#f3dcb8', 'opacity="0.8"')}
      ${path('M356 560c0-24 20-40 44-40s44 16 44 40v40h-88ZM580 560c0-24 20-40 44-40s44 16 44 40v40h-88Z', '#f4f0ea')}`,
    ),
  ],
  toast: [
    'Toast',
    tile(
      ['#8bc7ea', '#3f86bd'],
      gradient('steel', '#f5f7f9', '#b9c3cd') + gradient('bread', '#f8d9a0', '#e8b466'),
      `<g filter="url(#low)">${path('M330 330c-44-20-50-112 34-134 80-22 216-22 296 0 84 22 78 114 34 134v270H330Z', '#b9742f')}${path('M358 316c-36-16-34-80 26-94 72-18 184-18 256 0 60 14 62 78 26 94v270H358Z', 'url(#bread)')}</g>
      ${circle(440, 344, 20, '#6b3f17')}${circle(584, 344, 20, '#6b3f17')}${line('M452 400c30 40 90 40 120 0', '#6b3f17', 18)}${circle(398, 386, 24, '#f0987a', 'opacity="0.7"')}${circle(626, 386, 24, '#f0987a', 'opacity="0.7"')}
      <g filter="url(#soft)">${path('M206 566a88 88 0 0 1 88-88h436a88 88 0 0 1 88 88v164a88 88 0 0 1-88 88H294a88 88 0 0 1-88-88Z', 'url(#steel)')}</g>${rect(300, 500, 424, 34, 17, '#5b6670')}${rect(286, 816, 90, 34, 12, '#4a545d')}${rect(648, 816, 90, 34, 12, '#4a545d')}
      ${circle(700, 668, 44, '#e65f45')}${rect(692, 634, 16, 40, 8, '#fff')}${rect(270, 640, 220, 22, 11, '#fff', 'opacity="0.8"')}`,
    ),
  ],
  plane: [
    'Paper Plane',
    tile(
      ['#ffb35c', '#ef5a5f'],
      '',
      `${line('M196 812c90-6 158-40 206-104', '#fff', 14, 'stroke-dasharray="30 34" opacity="0.75"')}
      <g filter="url(#soft)">${path('M808 236 226 470l166 78Z', '#ffffff')}${path('M808 236 392 548l24 186Z', '#d5dce6')}${path('M808 236 416 734l84-134Z', '#aeb9c8')}${path('M808 236 500 600l160 86Z', '#f3f6fa')}</g>`,
    ),
  ],
  books: [
    'Bookshelf',
    tile(
      ['#5a3a28', '#2a1810'],
      gradient('shelf', '#c98a50', '#96592a'),
      `<g filter="url(#low)">${rect(232, 288, 92, 416, 18, '#e2b04a')}${rect(334, 340, 74, 364, 16, '#efe6d6')}${rect(418, 252, 104, 452, 18, '#b5423a')}${rect(532, 320, 82, 384, 16, '#3f7d6a')}<g transform="rotate(14 700 704)">${rect(634, 292, 92, 410, 18, '#4f7fb8')}</g></g>
      ${rect(232, 356, 92, 20, 0, '#a87a22')}${rect(232, 616, 92, 20, 0, '#a87a22')}${rect(446, 316, 48, 120, 10, '#f0c9a0')}${rect(532, 640, 82, 16, 0, '#2a5a4b')}${rect(356, 400, 30, 200, 10, '#b9a98f')}
      <g filter="url(#soft)">${rect(150, 704, 724, 60, 14, 'url(#shelf)')}</g>`,
    ),
  ],
  ghost: [
    'Lost File',
    tile(
      ['#6d5bd0', '#2c1f73'],
      gradient('sheet', '#ffffff', '#d9d5f5'),
      `<ellipse cx="512" cy="836" rx="210" ry="30" fill="#000" opacity="0.25"/>
      <g filter="url(#soft)">${path('M300 300a72 72 0 0 1 72-72h196l156 156v376c-26 30-60 30-86 0-28-30-58-30-84 0-28 30-56 30-84 0-28-30-58-30-84 0-28 30-60 30-86 0Z', 'url(#sheet)')}</g>${path('M568 228l156 156H616a48 48 0 0 1-48-48Z', '#b3aae6')}
      ${circle(432, 482, 36, '#2c1f73')}${circle(588, 482, 36, '#2c1f73')}${circle(444, 470, 12, '#fff')}${circle(600, 470, 12, '#fff')}<ellipse cx="510" cy="576" rx="34" ry="42" fill="#2c1f73"/>${circle(372, 552, 26, '#f7a8c4', 'opacity="0.8"')}${circle(648, 552, 26, '#f7a8c4', 'opacity="0.8"')}`,
    ),
  ],
  duck: [
    'Rubber Duck',
    tile(
      ['#aee3ee', '#4fb3cf'],
      gradient('duck', '#ffe26a', '#f6b91f'),
      `<g filter="url(#soft)">${path('M218 560c50 24 96 20 140-8 26-16 36-40 30-72-10-20-16-42-16-66 0-92 72-164 164-164s164 72 164 164c0 50-22 94-56 124 96 10 164 72 164 142 0 70-70 128-190 128H420c-116 0-202-96-202-248Z', 'url(#duck)')}</g>
      ${path('M664 392c50-20 108-10 128 14-10 44-70 66-138 48Z', '#ef7d2e')}${circle(588, 372, 30, '#22262c')}${circle(598, 362, 10, '#fff')}${path('M430 640c60-50 170-40 210 20-30 70-170 86-210-20Z', '#eda90f')}
      ${path('M40 770c80-40 160-40 236 0s158 40 236 0 160-40 236 0 158 40 236 0v260H40Z', '#ffffff', 'opacity="0.55"')}${path('M40 820c80-36 160-36 236 0s158 36 236 0 160-36 236 0 158 36 236 0v220H40Z', '#ffffff', 'opacity="0.7"')}`,
    ),
  ],
};

mkdirSync(out, { recursive: true });
for (const [id, [name, svg]] of Object.entries(icons)) {
  const titled = svg.replace('<defs>', `<title>${name}</title><defs>`);
  writeFileSync(join(out, `${id}.svg`), titled.replace(/>\s+</g, '><'));
}
console.log(`${Object.keys(icons).length} icons drawn`);
