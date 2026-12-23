import { animate, useMotionValue, useReducedMotion } from 'motion/react';
import { Switch as Radix } from 'radix-ui';
import { type PointerEvent, useLayoutEffect, useRef } from 'react';
import { playGlass } from '@/lib/glass-sounds';
import { useGlass } from '@/lib/use-glass';
import { bend, MOST_BENT } from './bend';
import { Glass } from './glass';

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  'aria-labelledby': string;
  'aria-describedby'?: string;
}

export function Switch(props: SwitchProps) {
  return useGlass() ? <GlassSwitch {...props} /> : <PlainSwitch {...props} />;
}

function PlainSwitch(props: SwitchProps) {
  return (
    <Radix.Root
      {...props}
      className="group inline-flex h-5 w-10 shrink-0 items-center rounded-full border border-control-line px-0.5 transition-colors duration-instant disabled:opacity-40 data-[state=checked]:border-accent data-[state=checked]:bg-accent forced-colors:data-[state=checked]:bg-system-highlight"
    >
      <Radix.Thumb className="size-3 rounded-full bg-control-line transition-transform duration-quick ease-out data-[state=checked]:translate-x-5.5 data-[state=checked]:bg-on-accent forced-colors:bg-system-text motion-reduce:transition-none" />
    </Radix.Root>
  );
}

const spring = { type: 'spring', stiffness: 460, damping: 27 } as const;
const STRETCH = 0.0004;

/** How far the knob can go. Read each time, since the text size changes it. */
function travelOf(track: HTMLElement | null, knob: HTMLElement | null): number {
  if (!track || !knob) return 0;
  const { paddingLeft } = getComputedStyle(track);
  return track.clientWidth - knob.offsetWidth - 2 * Number.parseFloat(paddingLeft);
}

/**
 * The knob is white at rest. Held, it grows past its track and turns into a clear
 * lens, through which the track shows. It can be dragged as well as clicked.
 */
function GlassSwitch({ checked, onCheckedChange, ...props }: SwitchProps) {
  const track = useRef<HTMLButtonElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const place = useMotionValue(0);
  const settled = useRef(false);
  const still = useReducedMotion() ?? false;
  const press = useRef<{ x: number; from: number; dragged: boolean } | null>(null);
  /** A drag already decided; the click that follows it must not decide again. */
  const ignoresClick = useRef(false);

  const travel = () => travelOf(track.current, knob.current);

  // Before the first placing below, so that one is drawn too.
  useLayoutEffect(() => {
    const draw = () => {
      if (!knob.current) return;
      // At either end it has to be its own shape again, however fast it still is.
      const most = travelOf(track.current, knob.current);
      const left = Math.min(Math.min(place.get(), most - place.get()) / 4, 1);
      const fast = Math.min(Math.abs(place.getVelocity()) * STRETCH, 0.3) * Math.max(left, 0);
      knob.current.style.transform = `translateX(${place.get()}px) scale(calc(${1 + fast} * var(--lift, 1)), calc(${1 - fast * 0.4} * var(--lift, 1)))`;
    };
    return place.on('change', draw);
  }, [place]);

  const settle = (on: boolean) =>
    animate(place, on ? travel() : 0, still ? { duration: 0 } : spring);
  const latest = useRef(settle);
  latest.current = settle;
  useLayoutEffect(() => {
    // In place when it first appears, and only animated from then on.
    if (settled.current) void latest.current(checked);
    else place.jump(checked ? travelOf(track.current, knob.current) : 0);
    settled.current = true;
  }, [checked, place]);

  const lift = (on: boolean) => {
    if (knob.current) knob.current.dataset.lifted = String(on);
    bend(knob.current, on ? 0.4 : MOST_BENT, on ? MOST_BENT : 1);
  };
  const letGo = (cancelled: boolean) => {
    const { current: held } = press;
    press.current = null;
    if (!held) return;
    lift(false);
    if (!held.dragged) return;
    ignoresClick.current = true;
    setTimeout(() => {
      ignoresClick.current = false;
    });
    const on = cancelled ? checked : place.get() > travel() / 2;
    if (on === checked) void settle(checked);
    else {
      playGlass(on ? 'on' : 'off');
      onCheckedChange(on);
    }
  };

  return (
    <Radix.Root
      {...props}
      ref={track}
      checked={checked}
      onCheckedChange={(next) => {
        if (ignoresClick.current) return;
        playGlass(next ? 'on' : 'off');
        onCheckedChange(next);
      }}
      onPointerDown={(event: PointerEvent) => {
        if (event.button !== 0) return;
        press.current = { x: event.clientX, from: place.get(), dragged: false };
        event.currentTarget.setPointerCapture(event.pointerId);
        lift(true);
      }}
      onPointerMove={(event: PointerEvent) => {
        const { current: held } = press;
        if (!held) return;
        const by = event.clientX - held.x;
        if (!held.dragged && Math.abs(by) < 4) return;
        held.dragged = true;
        place.set(Math.min(Math.max(held.from + by, 0), travel()));
      }}
      onPointerUp={() => letGo(false)}
      onPointerCancel={() => letGo(true)}
      className="glass-switch"
    >
      <Glass part="controls" ref={knob} aria-hidden data-lifted="false" className="glass-knob" />
    </Radix.Root>
  );
}
