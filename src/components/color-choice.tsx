import { Ban, Check, Pipette } from 'lucide-react';
import { suggestedColor, swatches } from '@/themes/personal';

interface ColorChoiceProps {
  value: string | null;
  onChange: (color: string | null) => void;
  /** What clearing the choice means, for example "Theme's own color". */
  resetLabel: string;
  'aria-label': string;
}

/** Ready-made colors, any other color, and a way back. */
export function ColorChoice({
  value,
  onChange,
  resetLabel,
  'aria-label': label,
}: ColorChoiceProps) {
  const isOwn = value !== null && !swatches.some(({ color }) => color === value);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't be laid out as a row.
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        data-liquid
        aria-label={resetLabel}
        title={resetLabel}
        aria-pressed={value === null}
        onClick={() => onChange(null)}
        className="swatch text-text-2"
      >
        <Ban aria-hidden size={14} strokeWidth={1.75} />
      </button>
      {swatches.map(({ color, name }) => (
        <button
          key={color}
          type="button"
          data-liquid
          aria-label={name}
          title={name}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
          className="swatch"
          style={{ backgroundColor: color }}
        >
          {value === color && (
            <Check aria-hidden size={14} strokeWidth={3} className="text-swatch-mark" />
          )}
        </button>
      ))}
      <label
        data-liquid
        title="Any color"
        className="swatch swatch-any"
        data-chosen={isOwn}
        style={isOwn ? { background: value } : undefined}
      >
        <input
          type="color"
          aria-label="Any color"
          value={value ?? suggestedColor}
          onChange={({ target }) => onChange(target.value)}
          className="absolute inset-0 size-full opacity-0"
        />
        <Pipette aria-hidden size={13} strokeWidth={2} className="text-swatch-mark" />
      </label>
    </div>
  );
}
