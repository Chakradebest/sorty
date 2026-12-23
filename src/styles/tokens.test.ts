// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { meanings } from '@/themes/tokens';

it('components take colors and text sizes from tokens', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter(
      (path) =>
        path.endsWith('.tsx') &&
        !path.includes('test') &&
        !path.includes('gallery') &&
        !path.includes('picker'),
    )
    .map((path) => join('src', path));
  expect(files.length).toBeGreaterThan(10);

  const rawValue = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b(?:text|rounded|shadow|duration)-\[/i;
  const offenders = files.filter((path) => rawValue.test(readFileSync(path, 'utf8')));
  expect(offenders).toEqual([]);
});

it('uses the same colors for Keep, Later and Trash as the contrast tests', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  for (const [mode, start] of [
    ['light', '[data-theme="light"] {'],
    ['dark', '\n[data-theme="dark"] {'],
  ] as const) {
    const block = css.slice(css.indexOf(start));
    const found = ['keep', 'later', 'trash'].map((name) => {
      const hex = new RegExp(`--${name}: #(\\w{6})`).exec(block)?.[1] ?? '';
      return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    });
    expect(found).toEqual(meanings[mode]);
  }
});
