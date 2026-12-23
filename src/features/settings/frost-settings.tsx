import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/button';
import { frostOf, type GlassPart, setPreferences, usePreferences } from '@/lib/preferences';
import { isWindows } from '@/lib/system';
import { SliderSetting } from './slider-setting';

const parts: readonly { part: GlassPart; label: string }[] = [
  { part: 'sidebar', label: 'Sidebar' },
  { part: 'bar', label: 'Button bars' },
  { part: 'pockets', label: 'Folder pockets' },
  { part: 'details', label: 'Details' },
  { part: 'menus', label: 'Menus and tips' },
  { part: 'dialogs', label: 'Dialogs' },
  { part: 'messages', label: 'Messages' },
  { part: 'controls', label: 'Buttons, switches and sliders' },
  { part: 'window', label: 'Window background' },
];

/** Frost of single parts, over the one that all of them share. */
export function FrostSettings() {
  const preferences = usePreferences();
  const { frosts, backdrop } = preferences;
  const id = useId();
  const [open, setOpen] = useState(() => Object.keys(frosts).length > 0);
  // The photo's colors are a blur already, so there the window has no frost to set.
  const shown = parts.filter(
    ({ part }) => part !== 'window' || (isWindows && backdrop !== 'colors'),
  );
  return (
    <div className="border-b border-line">
      <div className="flex min-h-14 items-center gap-2 py-3">
        <div className="mr-auto">
          <div>Frost for each element</div>
          <div className="text-caption text-text-2">
            Moving Frost above sets all of them at once.
          </div>
        </div>
        {Object.keys(frosts).length > 0 && (
          <Button onClick={() => setPreferences({ frosts: {} })}>Reset</Button>
        )}
        <Button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Choose'}
          <ChevronDown
            aria-hidden
            className={`size-4 transition-transform duration-quick ${open ? 'rotate-180' : ''}`}
          />
        </Button>
      </div>
      <div id={id} hidden={!open} className="pl-4 [&>*:last-child]:border-0">
        {shown.map(({ part, label }) => (
          <SliderSetting
            key={part}
            id={`${id}-${part}`}
            label={label}
            value={frostOf(preferences, part)}
            onChange={(value) => setPreferences({ frosts: { ...frosts, [part]: value } })}
          />
        ))}
      </div>
    </div>
  );
}
