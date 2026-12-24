import { describe, expect, it, vi } from 'vitest';
import { defaultGlass, frostOf, parsePreferences, resolveAppearance } from './preferences';

const defaults = {
  theme: 'system',
  palette: 'fjord',
  transparency: true,
  surface: 'glass',
  clarity: 'clear',
  glass: defaultGlass,
  frosts: {},
  backdrop: 'colors',
  seeThrough: 50,
  bar: 'floating',
  sidebar: 'full',
  playful: true,
  sounds: false,
  glassSounds: false,
  soundVolume: 60,
  colors: { main: null, accent: null, folders: null },
  folderColors: {},
  confirmTrash: false,
  showDetails: true,
  folderView: 'review',
  insideFolders: true,
  listSort: 'modified',
  listDescending: true,
  listGroup: 'none',
  folderOrder: 'added',
};

describe('parsePreferences', () => {
  it('uses defaults on first launch', () => {
    expect(parsePreferences(null)).toEqual(defaults);
  });

  it('reads saved values', () => {
    const saved = {
      theme: 'dark',
      palette: 'vinyl',
      transparency: false,
      surface: 'solid',
      clarity: 'clear',
      glass: { ...defaultGlass, frost: 60 },
      frosts: { menus: 0 },
      backdrop: 'wallpaper',
      seeThrough: 80,
      bar: 'docked',
      sidebar: 'rail',
      playful: false,
      sounds: true,
      glassSounds: true,
      soundVolume: 20,
      colors: { main: '#112233', accent: '#ff0000', folders: null },
      folderColors: { 'C:\\Photos': '#00ff00' },
      confirmTrash: true,
      showDetails: false,
      folderView: 'list',
      insideFolders: false,
      listSort: 'size',
      listDescending: false,
      listGroup: 'kind',
      folderOrder: 'size',
    };
    expect(parsePreferences(JSON.stringify(saved))).toEqual(saved);
  });

  it.each(['not json', 'null', '7', '{"theme":"neon","palette":"neon","transparency":"yes"}'])(
    'falls back to defaults for %s',
    (stored) => {
      expect(parsePreferences(stored)).toEqual(defaults);
    },
  );
});

describe('resolveAppearance', () => {
  const windows = { dark: true, reducedTransparency: false };

  it('follows Windows by default', () => {
    expect(resolveAppearance({ theme: 'system', transparency: true }, windows)).toEqual({
      theme: 'dark',
      transparency: 'on',
    });
  });

  it('lets the user override the theme', () => {
    const { theme } = resolveAppearance({ theme: 'light', transparency: true }, windows);
    expect(theme).toBe('light');
  });

  it('never turns on transparency that Windows has turned off', () => {
    const { transparency } = resolveAppearance(
      { theme: 'system', transparency: true },
      { ...windows, reducedTransparency: true },
    );
    expect(transparency).toBe('off');
  });
});

it('has the saved values from the very start', async () => {
  // Read while the module loads, when functions further down may not be ready yet.
  localStorage.setItem('sorty.appearance', JSON.stringify({ palette: 'vinyl', seeThrough: 80 }));
  vi.resetModules();
  const fresh = await import('./preferences');
  expect(fresh.getPreferences()).toMatchObject({ palette: 'vinyl', seeThrough: 80 });
  localStorage.clear();
});

it('gives parts without a frost of their own the shared one', () => {
  const saved = parsePreferences('{"glass":{"frost":40},"frosts":{"bar":0,"menus":400,"x":5}}');
  expect(saved.frosts).toEqual({ bar: 0 });
  expect(frostOf(saved, 'bar')).toBe(0);
  expect(frostOf(saved, 'menus')).toBe(40);
});
