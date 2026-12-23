import { animate, useMotionValue, useReducedMotion } from 'motion/react';
import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useRef } from 'react';
import { playGlass } from '@/lib/glass-sounds';
import { usePreferences } from '@/lib/preferences';
import { bend, MOST_BENT } from './bend';
import { Glass } from './glass';

/** Where the droplet rests when no pointer is on the bar. */
export interface Lit {
  /** `data-drop` of a button. */
  readonly drop: string;
  /** Letting go now would do it. */
  readonly commits: boolean;
}

interface GlassBarProps {
  label: string;
  busy?: boolean;
  /** As for Glass. */
  tone?: 'light' | 'dark' | undefined;
  /** Opacity of the tint, where what's beneath is known to need less than usual. */
  tint?: number | undefined;
  /** Strength of the shadow: more over something busy, less over something plain. */
  shade?: number | undefined;
  lit?: Lit | null;
  className?: string;
  children: ReactNode;
}

/** The edge in front hurries and the one behind follows, which stretches the droplet. */
const front = { type: 'spring', stiffness: 620, damping: 34 } as const;
const back = { type: 'spring', stiffness: 300, damping: 26 } as const;
/** Pixels before a press becomes a slide, and how far off the bar a slide cancels. */
const SLIDES = 8;
const LETS_GO = 64;

const shapes = {
  floating: 'inset-x-0 bottom-4 mx-auto w-fit rounded-full',
  icons: 'inset-x-0 bottom-4 mx-auto w-fit rounded-full',
  docked: 'inset-x-0 bottom-0 justify-center rounded-t-none rounded-b-card',
} as const;

/**
 * A floating toolbar. A droplet of thicker glass lies under the button in use. It
 * flows after the pointer, and can be pressed and slid along the bar: letting go
 * over a button presses it. It also goes ahead of a dragged file, to show what
 * letting go would do.
 */
export function GlassBar({
  label,
  busy = false,
  tone,
  tint,
  shade,
  lit = null,
  className = '',
  children,
}: GlassBarProps) {
  const { bar: shape, clarity } = usePreferences();
  const bar = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const left = useMotionValue(0);
  const right = useMotionValue(0);
  const still = useReducedMotion() ?? false;
  const press = useRef<{ x: number; sliding: boolean } | null>(null);

  useEffect(() => {
    // One small element without content or siblings in flow, so this costs no layout of others.
    const place = () => {
      if (!drop.current) return;
      drop.current.style.left = `${left.get()}px`;
      drop.current.style.width = `${Math.max(right.get() - left.get(), 0)}px`;
    };
    const stops = [left.on('change', place), right.on('change', place)];
    return () => {
      for (const stop of stops) stop();
    };
  }, [left, right]);

  const buttons = () => [
    ...(bar.current?.querySelectorAll<HTMLElement>('[data-drop]:not(:disabled)') ?? []),
  ];
  /** The label under the droplet is magnified, as through a lens. */
  const magnify = (button: HTMLElement | null | undefined) => {
    for (const each of buttons()) each.dataset.under = String(each === button);
  };
  const flowTo = (button: HTMLElement | null | undefined) => {
    const droplet = drop.current;
    if (!droplet) return;
    const wasVisible = droplet.dataset.visible === 'true';
    droplet.dataset.visible = String(Boolean(button));
    magnify(button);
    if (!button) return;
    const from = button.offsetLeft;
    const to = from + button.offsetWidth;
    // It appears in place and only flows from one button to the next.
    if (still || !wasVisible) {
      left.jump(from);
      right.jump(to);
      return;
    }
    const goesRight = from > left.get();
    animate(left, from, goesRight ? back : front);
    animate(right, to, goesRight ? front : back);
  };
  const flow = useRef(flowTo);
  flow.current = flowTo;

  const target = lit?.drop;
  const resting = () =>
    target ? bar.current?.querySelector<HTMLElement>(`[data-drop="${target}"]`) : null;
  const rest = useRef(resting);
  rest.current = resting;
  // biome-ignore lint/correctness/useExhaustiveDependencies: moves when the target changes.
  useEffect(() => flow.current(rest.current()), [target]);

  const setState = (name: 'pressed' | 'sliding', on: boolean) => {
    if (bar.current) bar.current.dataset[name] = String(on);
  };

  /** Nearest button to a point along the bar. */
  const nearest = (x: number) => {
    const distance = (button: HTMLElement) =>
      Math.abs(button.offsetLeft + button.offsetWidth / 2 - x);
    return buttons().sort((a, b) => distance(a) - distance(b))[0];
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pane = event.currentTarget;
    const box = pane.getBoundingClientRect();
    const x = event.clientX - box.left;
    pane.style.setProperty('--at-x', `${x}px`);
    pane.style.setProperty('--at-y', `${event.clientY - box.top}px`);
    // The light on the rim turns toward the pointer.
    pane.style.setProperty('--light', `${((x / box.width) * 2 - 1) * 60}deg`);

    const { current: held } = press;
    if (!held) return;
    if (!held.sliding) {
      if (Math.abs(event.clientX - held.x) < SLIDES) return;
      held.sliding = true;
      // The bar gets the rest of this press, so no button is clicked by accident.
      pane.setPointerCapture(event.pointerId);
      setState('sliding', true);
      // Otherwise the button it started on keeps the focus, and Space would press it.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    const under = nearest(x);
    if (!under) return;
    if (under.dataset.under !== 'true') playGlass('pass', x / box.width);
    const half = under.offsetWidth / 2;
    const middle = Math.min(Math.max(x, half), pane.clientWidth - half);
    magnify(under);
    animate(left, middle - half, still ? { duration: 0 } : front);
    animate(right, middle + half, still ? { duration: 0 } : front);
  };

  const release = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const { current: held } = press;
    press.current = null;
    setState('pressed', false);
    if (!held) return;
    bend(bar.current, MOST_BENT, 1, { stiffness: 380, damping: 13 });
    if (!held.sliding) return;
    setState('sliding', false);
    const box = event.currentTarget.getBoundingClientRect();
    const away = event.clientY < box.top - LETS_GO || event.clientY > box.bottom + LETS_GO;
    const button = cancelled || away ? undefined : nearest(event.clientX - box.left);
    flowTo(button ?? resting());
    if (!button) return;
    // A menu's button opens on the way down rather than on a click.
    if (button.ariaHasPopup) {
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    } else button.click();
  };

  const tinted = clarity === 'tinted' ? undefined : tint;
  return (
    <Glass
      part="bar"
      ref={bar}
      tone={tone}
      role="toolbar"
      aria-label={label}
      aria-busy={busy}
      data-shape={shape}
      style={
        {
          ...(tinted !== undefined && { '--glass-needs': tinted }),
          ...(shade !== undefined && { '--shade': shade }),
        } as CSSProperties
      }
      className={`liquid-bar group/bar absolute z-10 flex touch-none items-center gap-0.5 p-1.5 ${shapes[shape]} ${className}`}
      onPointerMove={onPointerMove}
      onPointerOver={({ target }) => {
        if (press.current?.sliding) return;
        flowTo((target as Element).closest<HTMLElement>('[data-drop]:not(:disabled)'));
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        press.current = { x: event.clientX, sliding: false };
        setState('pressed', true);
        const box = event.currentTarget.getBoundingClientRect();
        playGlass('select', (event.clientX - box.left) / box.width);
        bend(bar.current, 1, MOST_BENT);
      }}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
      onPointerLeave={(event) => {
        if (press.current?.sliding) return;
        if (press.current) release(event, true);
        flowTo(resting());
      }}
    >
      <span aria-hidden className="inner-light" />
      <span
        ref={drop}
        aria-hidden
        data-visible="false"
        data-commits={lit?.commits ?? false}
        data-action={target}
        className="droplet"
      />
      {children}
    </Glass>
  );
}
