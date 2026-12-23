import { useReducedMotion } from 'motion/react';
import { type ComponentProps, type PointerEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { playGlass } from '@/lib/glass-sounds';
import { useGlass } from '@/lib/use-glass';
import { Glass } from './glass';
import { type Travel, travelAt, travelTime } from './spring';

/** Pixels before a press becomes a slide. */
const SLIDES = 6;
/** Stretch per pixel per second, and at most. */
const STRETCH = 0.00016;
const MOST = 0.3;
/** How much larger it is while it moves. */
const LIFT = 0.06;

interface Motion {
  readonly animation: Animation;
  readonly travel: Travel;
  readonly begun: number;
}

interface FlowProps extends ComponentProps<'div'> {
  axis: 'x' | 'y';
  /** Changes whenever another item is selected or items move. */
  selected: string;
}

/**
 * Marks the selected item in a group with a drop of glass, as in Apple's tab bars. It
 * flows to the next item, stretching with its speed, and magnifies what it passes
 * over. It can also be pressed and slid along the group. Items carry `data-flow`, and
 * the selected one `data-flow="on"`. Without glass, items mark themselves.
 */
export function Flow({ axis, selected, className = '', children, ...props }: FlowProps) {
  const isGlass = useGlass();
  const still = useReducedMotion() ?? false;
  const group = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  const motion = useRef<Motion | null>(null);
  const place = useRef(0);
  const press = useRef<{ at: number; sliding: boolean } | null>(null);
  /** The last place and time of a slide, for its speed. */
  const slide = useRef({ place: 0, time: 0, velocity: 0 });

  const items = () => [
    ...(group.current?.querySelectorAll<HTMLElement>('[data-flow]:not(:disabled)') ?? []),
  ];
  const chosen = () => items().find((item) => item.dataset.flow === 'on');
  const startOf = (item: HTMLElement) => (axis === 'y' ? item.offsetTop : item.offsetLeft);
  const lengthOf = (item: HTMLElement) => (axis === 'y' ? item.offsetHeight : item.offsetWidth);

  const shape = (at: number, velocity: number, lift: number) => {
    const fast = Math.min(Math.abs(velocity) * STRETCH, MOST);
    const [along, across] = [(1 + fast) * lift, (1 - fast * 0.35) * lift];
    const move = axis === 'y' ? `translateY(${at}px)` : `translateX(${at}px)`;
    return `${move} scale(${axis === 'y' ? `${across}, ${along}` : `${along}, ${across}`})`;
  };
  const lift = (on: boolean) => {
    if (drop.current) drop.current.dataset.lifted = String(on);
  };
  /** Where it is right now, also halfway through a movement. */
  const now = () => {
    const { current: moving } = motion;
    if (!moving) return { place: place.current, velocity: slide.current.velocity };
    return travelAt(moving.travel, (performance.now() - moving.begun) / 1000);
  };
  const stop = () => {
    motion.current?.animation.cancel();
    motion.current = null;
  };
  const rest = (at: number) => {
    stop();
    place.current = at;
    slide.current.velocity = 0;
    if (drop.current) drop.current.style.transform = shape(at, 0, 1);
    lift(false);
  };

  /**
   * The whole movement is worked out first and given to the browser, which plays it
   * smoothly even while a new page is being built.
   */
  const travelTo = (droplet: HTMLElement, to: number) => {
    const start = now();
    const travel = { from: start.place, to, velocity: start.velocity };
    const length = travelTime(travel);
    const steps = Math.ceil(length * 60);
    const wasLifted = droplet.dataset.lifted === 'true';
    // Swinging past the ends would make the list scroll for a moment.
    const all = items();
    const [first, last] = [all[0], all.at(-1)];
    const low = first ? startOf(first) : to;
    const high = last ? startOf(last) : to;
    const frames = Array.from({ length: steps + 1 }, (_, index) => {
      const share = index / steps;
      const at = travelAt(travel, share * length);
      const rises = wasLifted ? 1 : Math.min(share * 6, 1);
      const sinks = Math.min((1 - share) * 3, 1);
      const within = Math.min(Math.max(at.place, low), high);
      return shape(within, at.velocity, 1 + LIFT * rises * sinks * sinks * (3 - 2 * sinks));
    });
    stop();
    place.current = to;
    slide.current.velocity = 0;
    lift(true);
    droplet.style.transform = shape(to, 0, 1);
    const animation = droplet.animate({ transform: frames }, { duration: length * 1000 });
    const moving = { animation, travel, begun: performance.now() };
    motion.current = moving;
    animation.onfinish = () => {
      if (motion.current !== moving) return;
      motion.current = null;
      if (!press.current?.sliding) lift(false);
    };
  };

  /** Where an item is in the group, from the end to the start, so that up is higher. */
  const shareOf = (item: HTMLElement) => {
    const all = items();
    return 1 - all.indexOf(item) / Math.max(all.length - 1, 1);
  };
  const highlight = (item: HTMLElement | undefined) => {
    for (const each of items()) each.dataset.under = String(each === item);
  };

  const flowTo = (item: HTMLElement | undefined) => {
    const { current: droplet } = drop;
    if (!droplet) return;
    const wasVisible = droplet.dataset.visible === 'true';
    droplet.dataset.visible = String(Boolean(item));
    highlight(item);
    if (!item) return stop();
    const [width, height] = [`${item.offsetWidth}px`, `${item.offsetHeight}px`];
    const across = axis === 'y' ? item.offsetLeft : item.offsetTop;
    const sideways = `${across}px`;
    const { style } = droplet;
    const [left, top] = axis === 'y' ? [sideways, '0px'] : ['0px', sideways];
    // Along the way it may only grow: everything else means a new layout.
    const isSameRow = style.left === left && style.top === top;
    const isSameSize = axis === 'y' ? style.width === width : style.height === height;
    Object.assign(style, { width, height, left, top });
    const to = startOf(item);
    if (still || !wasVisible || !isSameRow || !isSameSize) return rest(to);
    if (Math.abs(to - place.current) < 0.5) {
      // Already there or on its way.
      if (!motion.current && droplet.dataset.lifted === 'true') travelTo(droplet, to);
      return;
    }
    travelTo(droplet, to);
  };
  const flow = useRef(flowTo);
  flow.current = flowTo;
  const find = useRef(chosen);
  find.current = chosen;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `selected` says when to look again.
  useLayoutEffect(() => {
    if (isGlass) flow.current(find.current());
  }, [selected, isGlass]);

  // Items also move when the window, the text size or the list changes.
  useEffect(() => {
    const element = group.current;
    if (!element || !isGlass) return;
    const observer = new ResizeObserver(() => {
      if (press.current || motion.current) return;
      const item = find.current();
      if (!item || !drop.current) return;
      // A layout change isn't a movement, so it is followed at once.
      drop.current.dataset.visible = 'false';
      flow.current(item);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isGlass]);

  const pointAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return axis === 'y'
      ? event.clientY - box.top + event.currentTarget.scrollTop
      : event.clientX - box.left;
  };
  const nearest = (at: number) => {
    const distance = (item: HTMLElement) => Math.abs(startOf(item) + lengthOf(item) / 2 - at);
    return items().sort((a, b) => distance(a) - distance(b))[0];
  };
  const release = (event: PointerEvent, cancelled: boolean) => {
    const { current: held } = press;
    press.current = null;
    if (!held) return;
    if (!held.sliding) {
      // The click that follows selects the item. Without one, the drop goes back.
      if (cancelled) flowTo(chosen());
      else requestAnimationFrame(() => !press.current && flow.current(find.current()));
      return;
    }
    const item = cancelled ? undefined : nearest(pointAt(event));
    if (item && item !== chosen()) {
      playGlass('select', shareOf(item));
      flowTo(item);
      item.click();
    } else flowTo(chosen());
  };

  if (!isGlass) {
    return (
      <div className={className} {...props}>
        {children}
      </div>
    );
  }
  return (
    <div
      ref={group}
      className={`relative ${className}`}
      onPointerDown={(event) => {
        const target = event.target as Element;
        const item = target.closest<HTMLElement>('[data-flow]:not(:disabled)');
        if (event.button !== 0 || !item) return;
        press.current = { at: axis === 'y' ? event.clientY : event.clientX, sliding: false };
        playGlass(axis === 'y' ? 'flow' : 'select', shareOf(item));
        flowTo(item);
      }}
      onPointerMove={(event) => {
        const { current: held } = press;
        const { current: droplet } = drop;
        if (!held || !droplet) return;
        const point = axis === 'y' ? event.clientY : event.clientX;
        if (!held.sliding) {
          if (Math.abs(point - held.at) < SLIDES) return;
          held.sliding = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          lift(true);
        }
        const at = pointAt(event);
        const item = nearest(at);
        const all = items();
        const [first, last] = [all[0], all.at(-1)];
        if (!item || !first || !last) return;
        if (item.dataset.under !== 'true') playGlass('pass', shareOf(item));
        highlight(item);
        droplet.style.width = `${item.offsetWidth}px`;
        const goal = Math.min(
          Math.max(at - lengthOf(item) / 2, startOf(first)),
          startOf(last) + lengthOf(last) - lengthOf(item),
        );
        // Catches up within a few events, so taking hold of it isn't a jump.
        const { place: from } = now();
        stop();
        const to = from + (goal - from) * 0.55;
        const passed = Math.max(event.timeStamp - slide.current.time, 1);
        const velocity = ((to - from) / passed) * 1000;
        const steady = slide.current.velocity * 0.7 + velocity * 0.3;
        slide.current = { place: to, time: event.timeStamp, velocity: steady };
        place.current = to;
        droplet.style.transform = shape(to, steady, 1 + LIFT);
      }}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
      {...props}
    >
      <Glass
        part="controls"
        ref={drop}
        aria-hidden
        zoom={1.06}
        rim={7}
        data-visible="false"
        data-lifted="false"
        className="flow-drop"
      />
      {children}
    </div>
  );
}
