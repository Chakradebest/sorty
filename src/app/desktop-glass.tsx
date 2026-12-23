import { useEffect, useMemo, useRef, useState } from 'react';
import { lensMap } from '@/components/lens';
import { api, wallpaperUrl } from '@/ipc/client';
import type { WallpaperView } from '@/ipc/generated/WallpaperView';
import { frostOf, usePreferences } from '@/lib/preferences';
import { appWindow } from '@/lib/window';

/** At full strength, in pixels. The window is far larger than any pane inside it. */
export const REACH = 130;
export const DEPTH = 150;
export const FROST = 34;
export const DISPERSION = 0.4;
/** The map of the lens is smooth, so it can be drawn small and stretched. */
const SHRINK = 4;

const fits = {
  fill: 'cover',
  fit: 'contain',
  stretch: 'fill',
  center: 'none',
  tile: 'none',
} as const;

/**
 * The desktop's wallpaper, lying exactly where it is on the screen, seen through the
 * window as if that were one thick piece of glass.
 */
export function DesktopGlass() {
  const preferences = usePreferences();
  const { glass } = preferences;
  const [wallpaper, setWallpaper] = useState<WallpaperView | null>(null);
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight });
  const picture = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    const load = () => void api.wallpaper().then((found) => current && setWallpaper(found));
    const resize = () => setSize({ width: innerWidth, height: innerHeight });
    load();
    // The wallpaper or the screen may have changed while something else was in front.
    addEventListener('focus', load);
    addEventListener('resize', resize);
    return () => {
      current = false;
      removeEventListener('focus', load);
      removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    if (!wallpaper || !appWindow) return;
    const place = ({ x, y }: { x: number; y: number }) => {
      if (!picture.current) return;
      const left = (wallpaper.x - x) / devicePixelRatio;
      const top = (wallpaper.y - y) / devicePixelRatio;
      picture.current.style.transform = `translate(${left}px, ${top}px)`;
    };
    void appWindow.innerPosition().then(place);
    // Without a frame, the window and its content begin at the same point.
    const moved = appWindow.onMoved(({ payload }) => place(payload));
    return () => void moved.then((stop) => stop());
  }, [wallpaper]);

  const reach = (glass.refraction / 100) * REACH;
  const depth = Math.max((glass.depth / 100) * DEPTH, 2);
  const splay = glass.splay / 100;
  const map = useMemo(() => {
    const width = Math.max(Math.round(size.width / SHRINK), 2);
    const height = Math.max(Math.round(size.height / SHRINK), 2);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return '';
    const image = context.createImageData(width, height);
    image.data.set(lensMap({ width, height, radius: 3, edge: depth / SHRINK, splay }));
    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
  }, [size, depth, splay]);

  if (!wallpaper) return null;
  const split = (glass.dispersion / 100) * DISPERSION;
  const [width, height] = [wallpaper.width / devicePixelRatio, wallpaper.height / devicePixelRatio];
  const url = wallpaperUrl(wallpaper.version);
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ filter: 'url(#window-lens)' }}>
      <svg aria-hidden="true" className="absolute size-0">
        <filter
          id="window-lens"
          filterUnits="userSpaceOnUse"
          primitiveUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
          x="0"
          y="0"
          width={size.width}
          height={size.height}
        >
          <feImage
            href={map}
            x="0"
            y="0"
            width={size.width}
            height={size.height}
            preserveAspectRatio="none"
            result="map"
          />
          {(['red', 'green', 'blue'] as const).map((channel, index) => (
            <Channel key={channel} name={channel} scale={reach * 2 * (1 + (index - 1) * split)} />
          ))}
          <feBlend in="red" in2="green" mode="screen" result="warm" />
          <feBlend in="warm" in2="blue" mode="screen" result="bent" />
          <feGaussianBlur
            in="bent"
            stdDeviation={(frostOf(preferences, 'window') / 100) * FROST}
            edgeMode="duplicate"
          />
          <feColorMatrix type="saturate" values="1.25" />
        </filter>
      </svg>
      <div
        ref={picture}
        className="absolute top-0 left-0"
        style={{
          width,
          height,
          backgroundColor: wallpaper.color,
          ...(wallpaper.fit === 'tile' && { backgroundImage: `url("${url}")` }),
        }}
      >
        {wallpaper.fit !== 'tile' && (
          <img src={url} alt="" className="size-full" style={{ objectFit: fits[wallpaper.fit] }} />
        )}
      </div>
    </div>
  );
}

const only = {
  red: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
  green: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
  blue: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
} as const;

function Channel({ name, scale }: { name: keyof typeof only; scale: number }) {
  return (
    <>
      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
        result={`${name}-bent`}
      />
      <feColorMatrix in={`${name}-bent`} type="matrix" values={only[name]} result={name} />
    </>
  );
}
