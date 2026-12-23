import { useId } from 'react';
import { Flow } from './flow';

interface SegmentedProps<Value extends string> {
  /** Null when nothing listed is in use. */
  value: Value | null;
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value) => void;
  'aria-labelledby': string;
}

/** A few short options side by side. The arrow keys move between them. */
export function Segmented<Value extends string>({
  value,
  options,
  onValueChange,
  'aria-labelledby': labelledBy,
}: SegmentedProps<Value>) {
  const name = useId();
  return (
    <Flow
      axis="x"
      selected={value ?? ''}
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="segmented"
    >
      {options.map((option) => (
        <label
          key={option.value}
          data-flow={option.value === value ? 'on' : 'off'}
          className="segment"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={option.value === value}
            onChange={() => onValueChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </Flow>
  );
}
