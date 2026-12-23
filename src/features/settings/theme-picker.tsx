import { useId } from 'react';
import { setPreferences, usePreferences } from '@/lib/preferences';
import { css } from '@/themes/color';
import { type Theme, themeGroups } from '@/themes/themes';
import { colorsOf, type Mode } from '@/themes/tokens';

/** Every theme as a small window in its own colors, light and dark side by side. */
export function ThemePicker() {
  const { palette } = usePreferences();
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">Color theme</legend>
      {themeGroups.map((group) => (
        <div key={group.name} className="pt-4">
          <h3 className="pb-2 text-caption text-text-2">
            <span className="font-strong text-text">{group.name}</span> {group.about}
          </h3>
          <div className={`grid gap-3 ${group.themes.length > 4 ? 'grid-cols-5' : 'grid-cols-4'}`}>
            {group.themes.map((theme) => (
              <label key={theme.id} className="relative flex cursor-default flex-col gap-1.5">
                <input
                  type="radio"
                  name={name}
                  className="peer sr-only"
                  checked={palette === theme.id}
                  onChange={() => setPreferences({ palette: theme.id })}
                />
                <span
                  data-liquid
                  className="overflow-hidden rounded-panel outline outline-line transition-transform duration-quick ease-out hover:outline-control-line peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
                >
                  <Miniature theme={theme} />
                </span>
                <span className="truncate text-center text-caption">{theme.name}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

function Miniature({ theme }: { theme: Theme }) {
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true" className="block w-full">
      <Half theme={theme} mode={theme.alwaysDark ? 'dark' : 'light'} />
      <g transform="translate(60 0)">
        <Half theme={theme} mode="dark" />
      </g>
    </svg>
  );
}

function Half({ theme, mode }: { theme: Theme; mode: Mode }) {
  const colors = colorsOf(theme, mode);
  const fill = (role: string) => css(colors[role] ?? [0, 0, 0]);
  return (
    <>
      <rect width="60" height="72" fill={fill('canvas')} />
      <rect x="16" y="9" width="44" height="63" fill={fill('surface')} />
      <rect x="4" y="14" width="8" height="3" rx="1.5" fill={fill('accent')} />
      <rect x="4" y="21" width="8" height="3" rx="1.5" fill={fill('text-3')} opacity="0.5" />
      <rect x="4" y="28" width="8" height="3" rx="1.5" fill={fill('text-3')} opacity="0.5" />
      <rect x="22" y="16" width="26" height="4" rx="2" fill={fill('text')} />
      <rect x="22" y="24" width="32" height="3" rx="1.5" fill={fill('text-3')} opacity="0.6" />
      <rect x="22" y="30" width="20" height="3" rx="1.5" fill={fill('text-3')} opacity="0.6" />
      <rect x="22" y="52" width="26" height="11" rx="5.5" fill={fill('primary')} />
    </>
  );
}
