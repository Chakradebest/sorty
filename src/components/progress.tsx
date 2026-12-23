import { Progress as Radix } from 'radix-ui';

interface ProgressProps {
  value: number;
  max: number;
  label: string;
}

export function Progress({ value, max, label }: ProgressProps) {
  const fraction = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <Radix.Root
      value={value}
      max={Math.max(max, 1)}
      aria-label={label}
      getValueLabel={() => `${value} of ${max}`}
      className="h-1 overflow-hidden rounded-full bg-pressed [mask:var(--progress-mask)] forced-colors:border"
    >
      <Radix.Indicator
        className="h-full origin-left bg-text-2 transition-transform duration-standard ease-out motion-reduce:transition-none forced-colors:bg-system-highlight"
        style={{ transform: `scaleX(${fraction})` }}
      />
    </Radix.Root>
  );
}
