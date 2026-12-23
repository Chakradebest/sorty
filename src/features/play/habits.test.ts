import { beforeEach, expect, it } from 'vitest';
import { learn, suggest } from './habits';

const folders = [{ id: 1 }, { id: 2 }];
beforeEach(() => localStorage.clear());

it('suggests a folder once there is a clear habit for that kind of file', () => {
  learn({ name: 'a.pdf' }, 1);
  expect(suggest({ name: 'x.PDF' }, folders)).toBeNull();
  learn({ name: 'b.PDF' }, 1);
  expect(suggest({ name: 'x.pdf' }, folders)).toBe(1);
  expect(suggest({ name: 'x.jpg' }, folders)).toBeNull();
});

it('stays quiet when files go everywhere, and follows a new habit', () => {
  for (const id of [1, 2, 1, 2]) learn({ name: 'a.jpg' }, id);
  expect(suggest({ name: 'x.jpg' }, folders)).toBeNull();
  for (const id of [2, 2, 2]) learn({ name: 'a.jpg' }, id);
  expect(suggest({ name: 'x.jpg' }, folders)).toBe(2);
});

it('never suggests a folder that is gone, and survives broken storage', () => {
  learn({ name: 'a.pdf' }, 9);
  learn({ name: 'a.pdf' }, 9);
  expect(suggest({ name: 'x.pdf' }, folders)).toBeNull();
  localStorage.setItem('sorty.habits', 'oops');
  expect(suggest({ name: 'x.pdf' }, folders)).toBeNull();
});
