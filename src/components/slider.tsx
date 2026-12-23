import { Slider as Radix } from 'radix-ui';
import { useRef } from 'react';
import { playGlass } from '@/lib/glass-sounds';
import { useGlass } from '@/lib/use-glass';
import { bend, MOST_BENT } from './bend';
import { Glass } from './glass';

interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  onValueChange: (value: number) => void;
  'aria-labelledby': string;
  'aria-describedby'?: string;
}

export function Slider({
  value,
  min = 0,
  max = 100,
  onValueChange,
  'aria-labelledby': labelledBy,
  'aria-describedby': describedBy,
}: SliderProps) {
  const isGlass = useGlass();
  const knob = useRef<HTMLDivElement>(null);
  const lift = (on: boolean) => {
    if (!knob.current || knob.current.dataset.lifted === String(on)) return;
    knob.current.dataset.lifted = String(on);
    bend(knob.current, on ? 0.4 : MOST_BENT, on ? MOST_BENT : 1);
  };
  return (
    <Radix.Root
      value={[value]}
      min={min}
      max={max}
      onValueChange={([next]) => {
        if (next === undefined) return;
        const share = (next - min) / (max - min);
        // A drop for every twentieth, not for every step.
        if (Math.round(share * 20) !== Math.round(((value - min) / (max - min)) * 20)) {
          playGlass('pass', share);
        }
        onValueChange(next);
      }}
      onPointerDown={() => lift(true)}
      onPointerUp={() => lift(false)}
      onLostPointerCapture={() => lift(false)}
      className="relative flex h-control w-52 shrink-0 touch-none items-center"
    >
      <Radix.Track className="relative h-1.5 grow rounded-full bg-pressed outline outline-line">
        <Radix.Range className="absolute h-full rounded-full bg-accent forced-colors:bg-system-highlight" />
      </Radix.Track>
      <Radix.Thumb
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        className="block rounded-full"
      >
        {isGlass ? (
          <Glass
            part="controls"
            ref={knob}
            aria-hidden
            data-lifted="false"
            className="glass-knob"
          />
        ) : (
          <span className="block h-4.5 w-4.5 rounded-full border-4 border-raised bg-accent shadow-card outline outline-control-line" />
        )}
      </Radix.Thumb>
    </Radix.Root>
  );
}
