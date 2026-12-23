import { expect, it } from 'vitest';
import { readExtensions, readNumber } from './rule-dialog';

it('reads file types however they are typed', () => {
  expect(readExtensions('PDF, .docx;*.txt  pdf')).toEqual(['pdf', 'docx', 'txt']);
  expect(readExtensions(' , ')).toEqual([]);
});

it('reads numbers, with nothing meaning no limit', () => {
  expect(['', '1.5', '1,5', '30'].map(readNumber)).toEqual([0, 1.5, 1.5, 30]);
  expect(['ten', '-3', '1e999'].map(readNumber)).toEqual([null, null, null]);
});
