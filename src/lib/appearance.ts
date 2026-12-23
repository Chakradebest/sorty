import { findTheme } from '@/themes/themes';
import { styleSheet } from '@/themes/tokens';
import { measureWidth } from './narrow';
import {
  currentTheme,
  frostOf,
  getPreferences,
  type Preferences,
  resolveAppearance,
  subscribeToPreferences,
} from './preferences';
import { isWindows, system } from './system';
import { appWindow } from './window';

/** Applies the appearance now, and again whenever Sorty's or Windows' settings change. */
export function startAppearance(): void {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');

  const colors = document.createElement('style');
  document.head.append(colors);

  const apply = () => {
    const appearance = resolveAppearance(getPreferences(), {
      dark: dark.matches,
      reducedTransparency: reducedTransparency.matches,
    });
    const ownFolders = getPreferences().colors.folders;
    colors.textContent = `${styleSheet(currentTheme())}${ownFolders ? `:root{--folder-color:${ownFolders}}` : ''}`;
    document.documentElement.dataset.theme = findTheme(getPreferences().palette).alwaysDark
      ? 'dark'
      : appearance.theme;
    document.documentElement.dataset.transparency = appearance.transparency;
    // Without transparency nothing shows through, whatever the glass is set to.
    const { surface, clarity, glass, backdrop, seeThrough } = getPreferences();
    const { style } = document.documentElement;
    style.setProperty('--glass-angle', `${glass.angle}deg`);
    style.setProperty('--glass-shine', String(glass.light / 80));
    style.setProperty('--glass-spread', `${4 + glass.splay * 0.2}px`);
    document.documentElement.dataset.surface =
      appearance.transparency === 'off' ? 'solid' : surface;
    document.documentElement.dataset.clarity = clarity;
    style.setProperty('--control-frost', String(frostOf(getPreferences(), 'controls') / 100));
    showDesktop(backdrop, seeThrough / 100);
    measureWidth();
  };

  // Mica is drawn by Windows and follows the window's theme, not the page's.
  const applyToWindow = () => {
    const { theme: mode, palette } = getPreferences();
    const theme = findTheme(palette).alwaysDark ? 'dark' : mode;
    void appWindow?.setTheme(theme === 'system' ? null : theme);
  };

  addEventListener('resize', measureWidth);

  // Glass steps back while another window is in use.
  const noteFocus = () => {
    document.documentElement.dataset.focused = String(document.hasFocus());
  };
  noteFocus();
  document.documentElement.dataset.system = system.name;
  addEventListener('focus', noteFocus);
  addEventListener('blur', noteFocus);

  // Menus skip their animation when opened from the keyboard.
  const noteInput = ({ type }: Event) => {
    document.documentElement.dataset.input = type === 'keydown' ? 'keyboard' : 'pointer';
  };
  addEventListener('keydown', noteInput, { capture: true, passive: true });
  addEventListener('pointerdown', noteInput, { capture: true, passive: true });

  apply();
  applyToWindow();
  dark.addEventListener('change', apply);
  reducedTransparency.addEventListener('change', apply);
  subscribeToPreferences(() => {
    apply();
    applyToWindow();
  });
}

/** Makes room for what is behind the window, only where it can be shown. */
function showDesktop(wanted: Preferences['backdrop'], share: number): void {
  const root = document.documentElement;
  const backdrop = isWindows && root.dataset.surface === 'glass' ? wanted : 'colors';
  root.dataset.backdrop = backdrop;
  root.style.setProperty('--see', backdrop === 'colors' ? '0' : String(share));
}
