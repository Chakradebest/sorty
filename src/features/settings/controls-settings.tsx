import { Check, Clock, SkipForward } from 'lucide-react';
import { useId } from 'react';
import { GlassBar } from '@/components/glass-bar';
import { Segmented } from '@/components/segmented';
import { Select } from '@/components/select';
import { type Clarity, type Preferences, setPreferences, usePreferences } from '@/lib/preferences';
import { iconUrl } from '@/themes/icons';
import { ChoicePicker } from './choice-picker';
import { GlassSettings } from './glass-settings';
import { Setting } from './setting';

const clarityOptions: readonly { value: Clarity; label: string }[] = [
  { value: 'clear', label: 'Clearest' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'tinted', label: 'Tinted' },
];

const folderOrderOptions: readonly { value: Preferences['folderOrder']; label: string }[] = [
  { value: 'added', label: 'Added first' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Largest' },
  { value: 'left', label: 'Most to review' },
];

const scene = (
  <>
    <circle cx="84" cy="22" r="11" className="fill-later" opacity="0.55" />
    <path d="M0 40c20-16 38-16 58-4s40 6 62-10v38H0Z" className="fill-accent" opacity="0.45" />
    <path d="M0 52c26-14 50-8 70-2s34 2 50-8v22H0Z" className="fill-accent" opacity="0.8" />
  </>
);
const dots = (
  <>
    {[42, 60, 78].map((x) => (
      <circle key={x} cx={x} cy="46" r="3.5" className="fill-text" />
    ))}
  </>
);
const pill = { x: 28, y: 37, width: 64, height: 18, rx: 9 };
const page = <rect x="8" y="6" width="104" height="52" rx="5" className="fill-surface" />;

/** What the floating buttons and the sidebar look like. */
export function ControlsSettings() {
  const { surface, clarity, bar, sidebar, folderOrder, transparency } = usePreferences();
  const id = useId();
  return (
    <>
      <h2 className="mt-8 font-strong">Buttons and navigation</h2>
      <div aria-hidden className="relative mt-3 h-40 overflow-hidden rounded-card">
        <img
          src={iconUrl('glass')}
          alt=""
          className="absolute inset-0 size-full scale-115 object-cover"
        />
        <GlassBar label="Preview" tone="light" lit={{ drop: 'keep', commits: false }}>
          {(
            [
              [Clock, 'later', 'Later', 'text-later'],
              [SkipForward, 'skip', 'Skip', ''],
              [Check, 'keep', 'Keep', 'text-keep'],
            ] as const
          ).map(([Icon, drop, label, color]) => (
            <span key={drop} data-drop={drop} className="action-button">
              <Icon size={20} strokeWidth={1.5} className={color} />
              {bar !== 'icons' && label}
            </span>
          ))}
        </GlassBar>
      </div>
      <p className="pt-2 text-caption text-text-2">
        Try it: press the bar and slide along it.
        {!transparency && ' Glass needs Transparency, which is off above.'}
      </p>
      <ChoicePicker
        legend="Material"
        value={surface}
        onChange={(next) => setPreferences({ surface: next })}
        choices={[
          {
            value: 'glass',
            label: 'Liquid glass',
            picture: (
              <>
                {scene}
                <rect {...pill} className="fill-surface stroke-surface" fillOpacity="0.4" />
                {dots}
              </>
            ),
          },
          {
            value: 'frosted',
            label: 'Frosted',
            picture: (
              <>
                {scene}
                <rect {...pill} className="fill-surface" fillOpacity="0.8" />
                {dots}
              </>
            ),
          },
          {
            value: 'solid',
            label: 'Solid',
            picture: (
              <>
                {scene}
                <rect {...pill} className="fill-raised stroke-line" />
                {dots}
              </>
            ),
          },
        ]}
      />
      {surface === 'glass' && (
        <Setting
          id={`${id}-clarity`}
          label="Glass clarity"
          hint="How much shows through. Labels stay readable in all three."
        >
          <Segmented
            aria-labelledby={`${id}-clarity`}
            value={clarity}
            options={clarityOptions}
            onValueChange={(next) => setPreferences({ clarity: next })}
          />
        </Setting>
      )}
      {surface === 'glass' && <GlassSettings />}
      <ChoicePicker
        legend="Button bar"
        value={bar}
        onChange={(next) => setPreferences({ bar: next })}
        choices={[
          {
            value: 'floating',
            label: 'Floating',
            picture: (
              <>
                {page}
                <rect x="28" y="40" width="64" height="12" rx="6" className="fill-text-3" />
              </>
            ),
          },
          {
            value: 'icons',
            label: 'Icons only',
            picture: (
              <>
                {page}
                <rect x="42" y="40" width="36" height="12" rx="6" className="fill-text-3" />
              </>
            ),
          },
          {
            value: 'docked',
            label: 'Along the bottom',
            picture: (
              <>
                {page}
                <path d="M8 44h104v9a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5Z" className="fill-text-3" />
              </>
            ),
          },
        ]}
      />
      <ChoicePicker
        legend="Sidebar"
        value={sidebar}
        onChange={(next) => setPreferences({ sidebar: next })}
        choices={[
          {
            value: 'full',
            label: 'Full',
            picture: (
              <>
                <rect x="38" y="6" width="82" height="58" className="fill-surface" />
                {[14, 24, 34].map((y) => (
                  <rect key={y} x="7" y={y} width="24" height="4" rx="2" className="fill-text-3" />
                ))}
              </>
            ),
          },
          {
            value: 'rail',
            label: 'Compact',
            picture: (
              <>
                <rect x="18" y="6" width="102" height="58" className="fill-surface" />
                {[16, 27, 38].map((y) => (
                  <circle key={y} cx="9" cy={y} r="3" className="fill-text-3" />
                ))}
              </>
            ),
          },
        ]}
      />
      <Setting id={`${id}-folders`} label="Folders in the sidebar" hint="What comes first.">
        <Select
          aria-labelledby={`${id}-folders`}
          value={folderOrder}
          options={folderOrderOptions}
          onValueChange={(next) => setPreferences({ folderOrder: next })}
        />
      </Setting>
    </>
  );
}
