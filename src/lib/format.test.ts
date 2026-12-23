import { expect, it } from 'vitest';
import { formatDuration, formatSize, splitName } from './format';

it.each([
  [0, '0 bytes'],
  [1, '1 byte'],
  [999, '999 bytes'],
  [1024, '1 KB'],
  [1_048_000, '0.999 MB'],
  [1_572_864, '1.5 MB'],
  [123_456_789_012, '115 GB'],
])('formats %d bytes as %s', (bytes, text) => {
  expect(formatSize(bytes)).toBe(text);
});

it.each([
  [5, '0:05'],
  [65.4, '1:05'],
  [3725, '1:02:05'],
])('formats %d seconds as %s', (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text);
});

it('splits names so the extension stays visible', () => {
  const long = `${'a'.repeat(100)}-final.pdf`;
  expect(splitName(long)[1]).toBe('-final.pdf');
  for (const name of [
    long,
    '.gitignore',
    'a',
    '',
    'no extension at all',
    'x.verylongextensionname',
  ]) {
    expect(splitName(name).join('')).toBe(name);
  }
});
