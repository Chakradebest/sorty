import { useId } from 'react';
import { ColorChoice } from '@/components/color-choice';
import { Segmented } from '@/components/segmented';
import { Slider } from '@/components/slider';
import { Switch } from '@/components/switch';
import { playSound } from '@/features/play/sounds';
import { isLight } from '@/lib/edition';
import { playGlass } from '@/lib/glass-sounds';
import { setPreferences, type Theme, usePreferences } from '@/lib/preferences';
import { system } from '@/lib/system';
import { ControlsSettings } from './controls-settings';
import { EngineSettings } from './engine-settings';
import { IconPicker } from './icon-picker';
import { Setting } from './setting';
import { ThemePicker } from './theme-picker';

const themeOptions: readonly { value: Theme; label: string }[] = [
  { value: 'system', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function SettingsScreen({ onCleared }: { onCleared: () => void }) {
  const { theme, transparency, confirmTrash, playful, sounds, glassSounds, soundVolume, colors } =
    usePreferences();
  const id = useId();

  return (
    <div className="mx-auto w-full max-w-160 px-6 py-8">
      <h1 className="mb-6 font-display text-title font-strong">Settings</h1>
      <h2 className="mb-1 font-strong">Appearance</h2>
      <Setting id={`${id}-theme`} label="Light or dark" hint={`Automatic follows ${system.name}.`}>
        <Segmented
          aria-labelledby={`${id}-theme`}
          value={theme}
          options={themeOptions}
          onValueChange={(next) => setPreferences({ theme: next })}
        />
      </Setting>
      <Setting
        id={`${id}-transparency`}
        label="Transparency"
        hint={`Liquid glass and see-through need this. Off whenever it’s off in ${system.name}.`}
      >
        <Switch
          aria-labelledby={`${id}-transparency`}
          aria-describedby={`${id}-transparency-hint`}
          checked={transparency}
          onCheckedChange={(next) => setPreferences({ transparency: next })}
        />
      </Setting>
      {!isLight && <ControlsSettings />}
      <h2 className="mt-8 font-strong">Color theme</h2>
      <ThemePicker />
      <h2 className="mt-8 mb-1 font-strong">Your own colors</h2>
      {(
        [
          ['main', 'Main color', 'Tints the window and everything gray.'],
          ['accent', 'Accent color', 'Marks what is selected and the main buttons.'],
          ['folders', 'Folder color', 'For all folders. Right-click one to give it its own.'],
        ] as const
      ).map(([key, label, hint]) => (
        <Setting key={key} id={`${id}-color-${key}`} label={label} hint={hint}>
          <ColorChoice
            aria-label={label}
            resetLabel="Theme’s own color"
            value={colors[key]}
            onChange={(color) => setPreferences({ colors: { ...colors, [key]: color } })}
          />
        </Setting>
      ))}
      {!isLight && (
        <>
          <h2 className="mt-8 font-strong">App icon</h2>
          <IconPicker />
        </>
      )}
      <h2 className="mt-8 mb-1 font-strong">Reviewing</h2>
      <Setting
        id={`${id}-trash`}
        label={`Ask before moving a file to the ${system.trash}`}
        hint="Either way, you can undo it."
      >
        <Switch
          aria-labelledby={`${id}-trash`}
          aria-describedby={`${id}-trash-hint`}
          checked={confirmTrash}
          onCheckedChange={(next) => setPreferences({ confirmTrash: next })}
        />
      </Setting>
      {!isLight && (
        <>
          <Setting
            id={`${id}-playful`}
            label="Playful sorting"
            hint="Files fly into their buttons, your app icon runs along, and finishing a folder is a party."
          >
            <Switch
              aria-labelledby={`${id}-playful`}
              aria-describedby={`${id}-playful-hint`}
              checked={playful}
              onCheckedChange={(next) => setPreferences({ playful: next })}
            />
          </Setting>
          <Setting
            id={`${id}-glass-sounds`}
            label="Liquid glass sounds"
            hint="Soft drops and chimes when you press, slide and switch."
          >
            <Switch
              aria-labelledby={`${id}-glass-sounds`}
              aria-describedby={`${id}-glass-sounds-hint`}
              checked={glassSounds}
              onCheckedChange={(next) => {
                setPreferences({ glassSounds: next });
                playGlass('on');
              }}
            />
          </Setting>
          {glassSounds && (
            <Setting id={`${id}-volume`} label="Volume of glass sounds">
              <Slider
                aria-labelledby={`${id}-volume`}
                value={soundVolume}
                onValueChange={(next) => setPreferences({ soundVolume: next })}
              />
            </Setting>
          )}
          <Setting
            id={`${id}-sounds`}
            label="Sorting sounds"
            hint="A run of decisions plays its own tune."
          >
            <Switch
              aria-labelledby={`${id}-sounds`}
              aria-describedby={`${id}-sounds-hint`}
              checked={sounds}
              onCheckedChange={(next) => {
                setPreferences({ sounds: next });
                playSound('done');
              }}
            />
          </Setting>
        </>
      )}
      <EngineSettings onCleared={onCleared} />
    </div>
  );
}
