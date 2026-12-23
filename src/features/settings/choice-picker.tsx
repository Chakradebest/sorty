import { type ReactNode, useId } from 'react';

interface Choice<Value extends string> {
  readonly value: Value;
  readonly label: string;
  /** Drawn in a 120 by 64 box, using theme colors. */
  readonly picture: ReactNode;
}

interface ChoicePickerProps<Value extends string> {
  legend: string;
  choices: readonly Choice<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}

/** A few options that are easier to see than to describe. */
export function ChoicePicker<Value extends string>({
  legend,
  choices,
  value,
  onChange,
}: ChoicePickerProps<Value>) {
  const name = useId();
  return (
    <fieldset className="pt-4">
      <legend className="float-left pb-2">{legend}</legend>
      <div className="clear-both grid grid-cols-3 gap-3">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className="relative flex cursor-default flex-col gap-1.5 text-center"
          >
            <input
              type="radio"
              name={name}
              className="peer sr-only"
              checked={choice.value === value}
              onChange={() => onChange(choice.value)}
            />
            <span
              data-liquid
              className="overflow-hidden rounded-panel outline outline-line hover:outline-control-line peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
            >
              <svg viewBox="0 0 120 64" aria-hidden="true" className="block w-full bg-canvas">
                {choice.picture}
              </svg>
            </span>
            <span className="text-caption">{choice.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
