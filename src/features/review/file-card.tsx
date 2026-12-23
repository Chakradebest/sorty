import { Check, Clock, SkipForward } from 'lucide-react';
import {
  animate,
  type TargetAndTransition,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from 'motion/react';
import * as m from 'motion/react-m';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Glass } from '@/components/glass';
import { FLIGHT, pathTo } from '@/features/play/effects';
import { readSwipe, type Swipe, type SwipeAction } from './gesture';
import { pocketAt } from './pockets';
import type { Tone } from './previews/tone';
import type { Motion } from './use-review';

const swipeLabels = {
  keep: { icon: Check, text: 'Keep', color: 'text-keep' },
  later: { icon: Clock, text: 'Later', color: 'text-later' },
  skip: { icon: SkipForward, text: 'Skip', color: '' },
} as const;

/** `spring-card` in DESIGN_SYSTEM.md. */
const spring = { type: 'spring', stiffness: 520, damping: 42, mass: 1 } as const;
const out = { duration: 0.2, ease: [0.23, 1, 0.32, 1] } as const;
const bouncy = { type: 'spring', stiffness: 420, damping: 26 } as const;
const instant = { duration: 0 };
/** How far a card tilts at the edge of the screen. */
const TILT = 3;

/** The theme's own corner, as a number that can be animated back to. */
const corner = () =>
  Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--radius-card')) ||
  12;

/** Into the button: up a little first, then down in an arc, shrinking all the way. */
function flight({ action }: Motion): TargetAndTransition | null {
  const path =
    action && pathTo(action, document.querySelector('[data-card]')?.parentElement ?? null);
  if (!path) return null;
  const side = Math.sign(path.x) || 1;
  const trash = action === 'trash';
  return {
    x: [null, path.x * 0.35, path.x],
    y: [null, -46, path.y],
    // Paper is crumpled into a ball on its way to the bin.
    scale: trash ? [null, 0.42, 0.05] : action === 'move' ? [null, 0.2, 0.05] : [null, 0.62, 0.05],
    rotate: trash ? [null, side * -16, side * 260] : [null, side * 7, side * 24],
    borderRadius: [null, trash ? 180 : 28, trash ? 320 : 40],
    opacity: [1, 1, 0.5],
    zIndex: 5,
    transition: {
      duration: FLIGHT / 1000,
      times: [0, 0.38, 1],
      ease: ['easeOut', 'easeIn'],
    },
  };
}

/** Where a card goes, and where undo brings it back from. */
function away({ action }: Motion) {
  switch (action) {
    case 'keep':
      return { x: '110%', opacity: 0 };
    case 'later':
      return { x: '-110%', opacity: 0 };
    case 'skip':
      return { y: '-80%', opacity: 0 };
    default:
      return { y: 24, opacity: 0 };
  }
}

const variants = {
  enter: (motion: Motion) => {
    if (!motion.animated) return { opacity: 1 };
    if (motion.playful) {
      if (motion.direction === 'forward') return { opacity: 1, scale: 0.955, y: 14 };
      const path =
        motion.action &&
        pathTo(motion.action, document.querySelector('[data-card]')?.parentElement ?? null);
      if (path) return { x: path.x, y: path.y, scale: 0.05, rotate: 40, opacity: 0.5, zIndex: 5 };
    }
    return motion.direction === 'back' ? away(motion) : { opacity: 0 };
  },
  shown: (motion: Motion) => ({
    x: 0,
    y: 0,
    opacity: 1,
    scale: 1,
    borderRadius: corner(),
    // While dragging, the tilt follows the pointer instead.
    ...(motion.playful && motion.direction === 'back' && { rotate: 0 }),
    transition: motion.playful ? bouncy : motion.animated ? out : instant,
  }),
  leave: (motion: Motion) => {
    if (!motion.animated || motion.direction === 'back') {
      return { opacity: 0, transition: instant };
    }
    return (motion.playful && flight(motion)) || { ...away(motion), transition: out };
  },
};

interface FileCardProps {
  motion: Motion;
  /** Of the upper part of the preview. */
  tone: Tone | undefined;
  onSwipe: (action: SwipeAction) => Promise<boolean>;
  /** The file is held over a folder, or was dropped into it. */
  onPocket: (destination: number | null) => void;
  onDrop: (destination: number) => Promise<boolean>;
  /** Called as the file is dragged toward another action, and with null when it's let go. */
  onAim: (swipe: Swipe | null) => void;
  children: ReactNode;
}

/** The current file. It follows the pointer exactly and can be caught again. */
export function FileCard({
  motion,
  tone,
  onSwipe,
  onAim,
  onPocket,
  onDrop,
  children,
}: FileCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-1000, 1000], [-TILT, TILT]);
  const [swipe, setShown] = useState<Swipe | null>(null);
  const aim = useRef<Swipe | null>(null);
  const setSwipe = (next: Swipe | null) => {
    // Tells others only when something visible changes, not on every movement.
    if (aim.current?.action === next?.action && aim.current?.commits === next?.commits) return;
    aim.current = next;
    setShown(next);
    onAim(next);
  };
  const [draggable, setDraggable] = useState(true);

  const read = (velocity: { x: number; y: number }) => {
    const box = card.current;
    if (!box) return null;
    const size = { width: box.offsetWidth, height: box.offsetHeight };
    return readSwipe({ x: x.get(), y: y.get() }, velocity, size);
  };
  const dragging = useRef(false);
  const over = useRef<number | null>(null);
  const scale = useMotionValue(1);
  const hold = (destination: number | null) => {
    if (over.current === destination) return;
    over.current = destination;
    onPocket(destination);
    // Small enough to see which folder it's about to go into.
    animate(scale, destination === null ? 1 : 0.2, spring);
  };
  const follow = () => {
    if (!dragging.current) return;
    setSwipe(over.current === null ? read({ x: 0, y: 0 }) : null);
  };
  useMotionValueEvent(x, 'change', follow);
  useMotionValueEvent(y, 'change', follow);

  // The sidebar only becomes a lens, which is costly, while the file is beneath it.
  const toSidebar = useRef(Number.POSITIVE_INFINITY);
  const setBeneath = (beneath: boolean) => {
    const { dataset } = document.documentElement;
    if (dataset.beneath !== String(beneath)) dataset.beneath = String(beneath);
  };
  useMotionValueEvent(x, 'change', (now) => setBeneath(now < -toSidebar.current));
  useEffect(
    () => () => {
      document.documentElement.dataset.beneath = 'false';
    },
    [],
  );

  const settle = (velocity: { x: number; y: number }) => {
    setSwipe(null);
    animate(x, 0, { ...spring, velocity: velocity.x });
    animate(y, 0, { ...spring, velocity: velocity.y });
  };

  const label = swipe && swipeLabels[swipe.action];
  return (
    <m.div
      ref={card}
      data-card
      custom={motion}
      variants={variants}
      initial="enter"
      animate="shown"
      exit="leave"
      style={{ x, y, rotate, scale }}
      drag={draggable}
      dragMomentum={false}
      onPointerDownCapture={(event: PointerEvent) => {
        // Players and scrolling documents need the pointer for themselves, but a
        // mouse can still drag a document, since it scrolls with the wheel.
        const target = event.target as Element;
        const own = target.closest('[data-own-input], button');
        setDraggable(!own || (event.pointerType === 'mouse' && own.tagName === 'SECTION'));
      }}
      onDragStart={() => {
        dragging.current = true;
        const sidebar = document.querySelector('.app-sidebar')?.getBoundingClientRect();
        const rest = (card.current?.getBoundingClientRect().left ?? 0) - x.get();
        if (sidebar) toSidebar.current = Math.max(rest - sidebar.right, 0);
      }}
      onDrag={(_, { point }) => hold(pocketAt(point))}
      onDragEnd={(_, { velocity }) => {
        dragging.current = false;
        const destination = over.current;
        if (destination !== null) {
          void onDrop(destination).then((done) => {
            if (done) {
              // It is already flying on from here, so nothing else may move it.
              onPocket(null);
              return;
            }
            hold(null);
            settle({ x: 0, y: 0 });
          });
          return;
        }
        const release = read(velocity);
        if (!release?.commits) {
          settle(velocity);
          return;
        }
        void onSwipe(release.action).then((done) => {
          setSwipe(null);
          if (!done) settle({ x: 0, y: 0 });
        });
      }}
      className="absolute inset-0 overflow-hidden rounded-card bg-raised shadow-card outline outline-line"
    >
      {children}
      {label && (
        <Glass
          part="messages"
          tone={tone}
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 top-6 mx-auto flex w-fit items-center gap-2 rounded-full px-5 py-2.5 font-strong transition-opacity duration-instant ${swipe.commits ? 'opacity-100' : 'opacity-60'}`}
        >
          <label.icon size={20} strokeWidth={swipe.commits ? 2.5 : 1.5} className={label.color} />
          {label.text}
        </Glass>
      )}
    </m.div>
  );
}
