import { Fragment, useId } from 'react';
import { Segmented } from '@/components/segmented';
import {
  defaultGlass,
  type GlassLook,
  type Preferences,
  setPreferences,
  usePreferences,
} from '@/lib/preferences';
import { isWindows } from '@/lib/system';
import { FrostSettings } from './frost-settings';
import { Setting } from './setting';
import { SliderSetting } from './slider-setting';

const controls: readonly {
  key: keyof GlassLook;
  label: string;
  hint: string;
  max?: number;
  unit?: string;
}[] = [
  {
    key: 'angle',
    label: 'Light angle',
    hint: 'Where the light on the edges comes from.',
    max: 360,
    unit: '°',
  },
  { key: 'light', label: 'Light', hint: 'How brightly the edges shine.' },
  { key: 'refraction', label: 'Refraction', hint: 'How strongly the edges bend what’s behind.' },
  { key: 'depth', label: 'Depth', hint: 'How thick the glass looks.' },
  { key: 'dispersion', label: 'Dispersion', hint: 'How much the edges split colors.' },
  { key: 'frost', label: 'Frost', hint: 'How blurred things look through it.' },
  { key: 'splay', label: 'Splay', hint: 'How far the bending fans out toward the middle.' },
];

const backdropOptions: readonly { value: Preferences['backdrop']; label: string }[] = [
  { value: 'colors', label: 'Photo and theme' },
  { value: 'wallpaper', label: 'Wallpaper' },
  { value: 'live', label: 'See-through' },
];

const presets: readonly {
  value: string;
  label: string;
  look: GlassLook;
}[] = [
  { value: 'standard', label: 'Standard', look: defaultGlass },
  {
    value: 'crystal',
    label: 'Crystal',
    look: {
      angle: 135,
      light: 100,
      refraction: 100,
      depth: 70,
      dispersion: 70,
      frost: 0,
      splay: 45,
    },
  },
  {
    value: 'water',
    label: 'Water',
    look: {
      angle: 160,
      light: 70,
      refraction: 85,
      depth: 100,
      dispersion: 15,
      frost: 4,
      splay: 90,
    },
  },
  {
    value: 'ice',
    label: 'Ice',
    look: {
      angle: 120,
      light: 85,
      refraction: 45,
      depth: 40,
      dispersion: 30,
      frost: 60,
      splay: 20,
    },
  },
];

export function GlassSettings() {
  const { glass, frosts, backdrop, seeThrough } = usePreferences();
  const id = useId();
  // A new frost for everything replaces those of single parts.
  const set = (change: Partial<GlassLook>) =>
    setPreferences({ glass: { ...glass, ...change }, ...('frost' in change && { frosts: {} }) });
  const isSame = (look: GlassLook) =>
    Object.keys(frosts).length === 0 && controls.every(({ key }) => look[key] === glass[key]);
  return (
    <section aria-label="Glass">
      <div className="flex items-center gap-2 pt-4 pb-1">
        <span id={`${id}-preset`} className="mr-auto">
          Glass
        </span>
        <Segmented
          aria-labelledby={`${id}-preset`}
          value={presets.find(({ look }) => isSame(look))?.value ?? null}
          options={presets}
          onValueChange={(next) => {
            const preset = presets.find(({ value }) => value === next);
            if (preset) set(preset.look);
          }}
        />
      </div>
      {controls.map(({ key, ...control }) => (
        <Fragment key={key}>
          <SliderSetting
            {...control}
            id={`${id}-${key}`}
            value={glass[key]}
            onChange={(value) => set({ [key]: value })}
          />
          {key === 'frost' && <FrostSettings />}
        </Fragment>
      ))}
      {isWindows && (
        <Setting
          id={`${id}-backdrop`}
          label="Window background"
          hint="The window as one piece of glass, shaped by every setting above. See-through shows whatever is behind it, live. Screenshots and screen sharing then leave Sorty out."
        >
          <Segmented
            aria-labelledby={`${id}-backdrop`}
            value={backdrop}
            options={backdropOptions}
            onValueChange={(next) => setPreferences({ backdrop: next })}
          />
        </Setting>
      )}
      {isWindows && backdrop !== 'colors' && (
        <SliderSetting
          id={`${id}-see`}
          label="Clearness"
          hint="How little the glass is tinted. High values make text harder to read."
          value={seeThrough}
          onChange={(value) => setPreferences({ seeThrough: value })}
        />
      )}
    </section>
  );
}
