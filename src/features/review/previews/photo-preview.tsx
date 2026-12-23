import { useEffect, useRef } from 'react';
import { setAmbient } from '@/app/ambient';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { currentTheme, getPreferences } from '@/lib/preferences';
import { css } from '@/themes/color';
import { extentOf, shadeFor, tintFor } from './clarity';
import { loadPhoto, usePhotoRoom } from './photos';
import type { OnDetail, OnTone } from './preview';
import { type Tones, tonesOf } from './tone';

interface PhotoPreviewProps {
  file: ReviewFile;
  download: boolean;
  onError: () => void;
  onDetail: OnDetail;
  onTone: OnTone;
}

export function PhotoPreview({ file, download, onError, onDetail, onTone }: PhotoPreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const room = usePhotoRoom();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the callbacks are only called.
  useEffect(() => {
    let current = true;
    loadPhoto(file, room, download)
      .then(({ bitmap, width, height }) => {
        const target = canvas.current;
        if (!current || !target) return;
        target.width = bitmap.width;
        target.height = bitmap.height;
        target.getContext('2d')?.drawImage(bitmap, 0, 0);
        onDetail('Dimensions', `${width} × ${height}`);
        try {
          const tones = paintGlow(glow.current, bitmap);
          setAmbient(glow.current);
          if (tones) onTone({ ...tones, ...clearestUnderBar(target, glow.current) });
        } catch {
          // Only the look of the glass depends on this. The photo is already there.
        }
      })
      .catch(() => current && onError());
    return () => {
      current = false;
    };
  }, [file.id, file.modifiedAt, room, download]);

  useEffect(() => {
    const target = canvas.current;
    return () => {
      // Gives the memory back at once instead of whenever it's collected.
      if (target) target.width = 0;
    };
  }, []);

  return (
    <div className="relative h-full">
      <canvas
        ref={glow}
        aria-hidden
        width={GLOW}
        height={GLOW}
        className="absolute inset-0 h-full w-full"
        style={{ opacity: GLOW_OPACITY }}
      />
      <canvas ref={canvas} className="relative h-full w-full object-contain" />
    </div>
  );
}

/** Pixels per side. Stretched over the card, so few that it needs no blur. */
const GLOW = 24;
const GLOW_OPACITY = 0.6;

/** Fills the space around the photo with its own colors, for the glass to catch. */
function paintGlow(target: HTMLCanvasElement | null, photo: ImageBitmap): Tones | undefined {
  const context = target?.getContext('2d');
  if (!context) return undefined;
  context.filter = 'blur(2px) saturate(1.3)';
  // Drawn past the edges, where the blur would otherwise fade out.
  context.drawImage(photo, -3, -3, GLOW + 6, GLOW + 6);
  const { data } = context.getImageData(0, 0, GLOW, GLOW);
  const { clientWidth, clientHeight } = context.canvas;
  // A wide photo leaves only its glow above and below, blended with the card.
  const showsGlow = photo.width / photo.height > clientWidth / clientHeight;
  const card = cardGray();
  return tonesOf(data, GLOW, GLOW, showsGlow ? { opacity: GLOW_OPACITY, over: card } : undefined);
}

const cardGray = () => (document.documentElement.dataset.theme === 'dark' ? 50 : 255);

/** Room that the action bar takes at the bottom of the card, with a little to spare. */
const BAR = { width: 680, height: 96 };

/** Redraws what shows beneath the bar and picks the glass that can be clearest over it. */
function clearestUnderBar(
  photo: HTMLCanvasElement,
  glow: HTMLCanvasElement | null,
): Partial<Tones> {
  const { clientWidth: width, clientHeight: height } = photo;
  const area = document.createElement('canvas');
  area.width = Math.min(BAR.width, width);
  area.height = Math.min(BAR.height, height);
  const context = area.getContext('2d', { willReadFrequently: true });
  if (!context || !glow || area.width === 0 || area.height === 0) return {};
  const gray = cardGray();
  context.fillStyle = css([gray, gray, gray]);
  context.fillRect(0, 0, area.width, area.height);
  context.translate((area.width - width) / 2, area.height - height);
  context.globalAlpha = GLOW_OPACITY;
  context.drawImage(glow, 0, 0, width, height);
  context.globalAlpha = 1;
  // As `object-contain` places it.
  const scale = Math.min(width / photo.width, height / photo.height);
  const shown = { width: photo.width * scale, height: photo.height * scale };
  const left = (width - shown.width) / 2;
  context.drawImage(photo, left, (height - shown.height) / 2, shown.width, shown.height);
  const { data } = context.getImageData(0, 0, area.width, area.height);
  const { clarity } = getPreferences();
  const theme = currentTheme();
  const extent = extentOf(data);
  const light = tintFor(theme, 'light', extent, clarity);
  const dark = tintFor(theme, 'dark', extent, clarity);
  const shade = shadeFor(extent);
  return dark <= light
    ? { bottom: 'dark', tint: dark, shade }
    : { bottom: 'light', tint: light, shade };
}
