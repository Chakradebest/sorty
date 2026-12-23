import {
  type ComponentProps,
  type CSSProperties,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { frostOf, type GlassPart, usePreferences } from '@/lib/preferences';
import { isWindows } from '@/lib/system';
import { bend, MOST_BENT } from './bend';
import { type LensShape, lensMap } from './lens';

/** At full strength: twice the pixels that the edge can shift what's behind it. */
const STRENGTH = 250;
/** At most this much more for blue and less for red, which colors the edge. */
const DISPERSION = 0.35;
/** Widest curved edge, in pixels. */
const EDGE = 60;
/** Strongest blur, in pixels. */
const FROST = 20;
/** Panes with small text get this much more, from this share of frost on. */
const FROSTED = 7;
const FROSTED_FROM = 0.1;

/** Blur of a pane with small text, in pixels, for a frost from 0 to 1. */
export const paneFrost = (frost: number) =>
  frost * FROST + FROSTED * Math.min(1, frost / FROSTED_FROM);

/** Bends less on small panes: past the far side there is nothing to show, only black. */
const strengthFor = (width: number, height: number, refraction: number, split: number) =>
  Math.min(
    STRENGTH * refraction,
    (Math.min(width, height) * 1.85 * Math.min(1, refraction * 1.3)) / (1 + split) / MOST_BENT,
  );

interface GlassProps extends ComponentProps<'div'> {
  /** What it is, which decides its frost in Settings. */
  part: GlassPart;
  /** `clear` shows more of what's behind, for a few large labels. `frosted` suits small text. */
  material?: 'clear' | 'frosted';
  /** Part of the window itself, so without glass there's no pane at all. */
  panel?: boolean;
  /** Magnifies what's behind it. */
  zoom?: number;
  /** Widest the bending edge may be, in pixels, so the middle stays sharp. */
  rim?: number;
  /** The theme that suits what's beneath, if known. Otherwise the app's own. */
  tone?: 'light' | 'dark' | undefined;
}

/** A floating pane of glass. Text on it uses `text`; `text-2` only when frosted. */
export function Glass({
  part,
  material = 'clear',
  tone,
  panel = false,
  zoom = 1,
  rim = EDGE,
  className = '',
  children,
  style,
  ref,
  ...props
}: GlassProps) {
  const pane = useRef<HTMLDivElement>(null);
  // Menus and toasts need the element too.
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      pane.current = element;
      if (typeof ref === 'function') return ref(element);
      if (ref) ref.current = element;
    },
    [ref],
  );
  // Only the web view on Windows can bend what's behind an element. The others blur it.
  const preferences = usePreferences();
  const { surface, glass, frosts } = preferences;
  const overLabel = rim < EDGE;
  // A drop over a label stays sharp, unless controls were given a frost of their own.
  const frost = (overLabel ? (frosts[part] ?? 0) : frostOf(preferences, part)) / 100;
  const depth = glass.depth / 100;
  const splay = glass.splay / 100;
  // Over labels, strong bending and split colors would only shred the letters.
  const refraction = (glass.refraction / 100) * (overLabel ? 0.35 : 1);
  // Splitting colors means bending three times. Large panes do without.
  const split = panel || overLabel ? 0 : (glass.dispersion / 100) * DISPERSION;
  const id = `lens-${useId().replace(/\W/g, '')}`;
  const [lens, setLens] = useState<LensShape & { map: string }>();

  useLayoutEffect(() => {
    const element = pane.current;
    if (!element || surface !== 'glass' || !isWindows) return setLens(undefined);
    const measure = () => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (width === 0 || height === 0) return;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      const edge = Math.max(2, Math.min(EDGE * depth, rim, Math.min(width, height) / 2.1));
      const reach = strengthFor(width, height, refraction, split) / 2;
      const shape = { width, height, radius, edge, splay, zoom, reach };
      setLens((known) =>
        known?.width === width &&
        known.height === height &&
        known.edge === edge &&
        known.splay === splay &&
        known.reach === reach
          ? known
          : { ...shape, map: draw(shape) },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [surface, depth, splay, refraction, split, zoom, rim]);

  // Settled once: a click must not start the animation of something already open.
  const [instant] = useState(() => document.documentElement.dataset.input === 'keyboard');

  // Light starts to bend as the pane arrives. Not for the keyboard, which shouldn't wait.
  const arrived = lens !== undefined;
  useLayoutEffect(() => {
    if (arrived && !instant) bend(pane.current, 0, 1);
  }, [arrived, instant]);

  const strength = lens ? strengthFor(lens.width, lens.height, refraction, split) : 0;
  return (
    <div
      ref={attach}
      data-material={material}
      data-theme={tone}
      data-panel={panel}
      data-instant={instant}
      className={`liquid text-text ${className}`}
      style={
        { ...style, '--frost': frost, ...(lens && { '--lens': `url(#${id})` }) } as CSSProperties
      }
      {...props}
    >
      {lens && (
        <svg aria-hidden="true" className="pointer-events-none absolute size-0">
          <filter
            id={id}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
            x="0"
            y="0"
            width={lens.width}
            height={lens.height}
          >
            <feImage
              href={lens.map}
              x="0"
              y="0"
              width={lens.width}
              height={lens.height}
              preserveAspectRatio="none"
              result="map"
            />
            <feGaussianBlur
              in="SourceGraphic"
              // Thicker glass scatters light more softly.
              stdDeviation={material === 'clear' ? frost * FROST : paneFrost(frost)}
              result="soft"
            />
            {split === 0 ? (
              <feDisplacementMap
                in="soft"
                in2="map"
                scale={strength}
                data-scale={strength}
                xChannelSelector="R"
                yChannelSelector="G"
                result="bent"
              />
            ) : (
              <>
                <Bent channel="red" scale={strength * (1 - split)} />
                <Bent channel="green" scale={strength} />
                <Bent channel="blue" scale={strength * (1 + split)} />
                <feBlend in="red" in2="green" mode="screen" result="warm" />
                <feBlend in="warm" in2="blue" mode="screen" result="bent" />
              </>
            )}
            <feColorMatrix in="bent" type="saturate" values="1.8" />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
}

const keep = {
  red: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
  green: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
  blue: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
} as const;

function Bent({ channel, scale }: { channel: keyof typeof keep; scale: number }) {
  return (
    <>
      <feDisplacementMap
        in="soft"
        in2="map"
        scale={scale}
        data-scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
        result={`${channel}-bent`}
      />
      <feColorMatrix in={`${channel}-bent`} type="matrix" values={keep[channel]} result={channel} />
    </>
  );
}

function draw(shape: LensShape): string {
  const canvas = document.createElement('canvas');
  canvas.width = shape.width;
  canvas.height = shape.height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(shape.width, shape.height);
  image.data.set(lensMap(shape));
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
