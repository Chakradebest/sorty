import { Slider } from '@/components/slider';
import { Setting } from './setting';

interface SliderSettingProps {
  id: string;
  label: string;
  hint?: string;
  value: number;
  max?: number;
  unit?: string;
  onChange: (value: number) => void;
}

/** A setting with a slider, and its value beside it. */
export function SliderSetting({
  id,
  label,
  hint,
  value,
  max = 100,
  unit = '%',
  onChange,
}: SliderSettingProps) {
  return (
    <Setting id={id} label={label} {...(hint && { hint })}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="w-10 text-right text-caption text-text-2 tabular-nums">
          {value}
          {unit}
        </span>
        <Slider
          aria-labelledby={id}
          {...(hint && { 'aria-describedby': `${id}-hint` })}
          value={value}
          max={max}
          onValueChange={onChange}
        />
      </div>
    </Setting>
  );
}
