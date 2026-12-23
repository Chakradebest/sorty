import { afterEach, expect, it } from 'vitest';
import { readShortcut } from './use-shortcuts';

afterEach(() => document.body.replaceChildren());

function press(key: string, options: KeyboardEventInit = {}, inside = '<div id="t"></div>') {
  document.body.innerHTML = inside;
  let result: string | number | null = null;
  const listen = (event: KeyboardEvent) => {
    result = readShortcut(event);
  };
  window.addEventListener('keydown', listen, { once: true });
  const event = new KeyboardEvent('keydown', { key, bubbles: true, ...options });
  document.getElementById('t')?.dispatchEvent(event);
  return result;
}

it.each([
  ['ArrowRight', 'keep'],
  ['K', 'keep'],
  ['ArrowLeft', 'later'],
  ['ArrowUp', 'skip'],
  ['Delete', 'trash'],
  ['?', 'help'],
  [' ', 'play'],
  ['Enter', 'suggested'],
  ['3', 3],
])('%s means %s', (key, action) => {
  expect(press(key)).toBe(action);
});

it('reads Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z, and leaves other combinations alone', () => {
  expect(press('z', { ctrlKey: true })).toBe('undo');
  expect(press('y', { ctrlKey: true })).toBe('redo');
  expect(press('Z', { ctrlKey: true, shiftKey: true })).toBe('redo');
  expect(press('s', { ctrlKey: true })).toBeNull();
  expect(press('ArrowLeft', { altKey: true })).toBeNull();
});

it('ignores a key that is held down', () => {
  expect(press('Delete', { repeat: true })).toBeNull();
});

it('leaves typing, dialogs and menus alone', () => {
  expect(press('k', {}, '<input id="t">')).toBeNull();
  expect(press('Delete', {}, '<div role="alertdialog"><button id="t"></button></div>')).toBeNull();
  expect(press('m', {}, '<div role="menu"><div id="t"></div></div>')).toBeNull();
});

it('gives a focused player or document its own keys', () => {
  const player = '<video id="t" data-own-input></video>';
  expect(press('ArrowRight', {}, player)).toBeNull();
  expect(press(' ', {}, player)).toBeNull();
  expect(press('Delete', {}, player)).toBe('trash');
});

it('lets Space press a focused button', () => {
  expect(press(' ', {}, '<button id="t"></button>')).toBeNull();
});
