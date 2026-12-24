import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { recall, remember, restore } from './memory';

let saved: [string, string][] = [];
beforeEach(() => {
  saved = [];
  localStorage.clear();
  sessionStorage.clear();
  mockIPC(async (command, payload) => {
    if (command !== 'memory_save') return;
    const { key, value } = payload as { key: string; value: string };
    await new Promise((done) => setTimeout(done, 5));
    saved.push([key, value]);
  });
});
afterEach(clearMocks);

it('brings back what the backend kept when the storage was emptied', () => {
  restore({ 'sorty.appearance': '{"theme":"dark"}' });
  expect(recall('sorty.appearance')).toBe('{"theme":"dark"}');
});

it('trusts the backend over what is left in the web view', () => {
  localStorage.setItem('sorty.appearance', 'old');
  restore({ 'sorty.appearance': 'kept' });
  expect(recall('sorty.appearance')).toBe('kept');
});

it('keeps newer changes when only the page is loaded anew', () => {
  restore({ 'sorty.appearance': 'kept' });
  remember('sorty.appearance', 'changed');
  restore({ 'sorty.appearance': 'kept' });
  expect(recall('sorty.appearance')).toBe('changed');
});

it('hands over what an older version kept', async () => {
  localStorage.setItem('sorty.habits', '{"pdf":{"7":2}}');
  restore({});
  await vi.waitFor(() =>
    // The test before may still be saving its own.
    expect(saved.filter(([key]) => key === 'sorty.habits')).toEqual([
      ['sorty.habits', '{"pdf":{"7":2}}'],
    ]),
  );
});

it('saves the newest value last, without one save for every step of a slider', async () => {
  for (let value = 1; value <= 50; value++) remember('sorty.appearance', String(value));
  await vi.waitFor(() => expect(saved.at(-1)).toEqual(['sorty.appearance', '50']));
  expect(saved.length).toBeLessThan(5);
});
