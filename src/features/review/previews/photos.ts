import { useEffect, useState } from 'react';
import { contentUrl } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';

/**
 * Photos, decoded and reduced to the size of the window.
 *
 * A phone photo takes 50 MB once decoded, and with a plain <img> the browser
 * engine keeps many of them. Measured after 160 photos, back in Settings: about
 * 520 MB this way, 710 MB with <img>. Only the current file and the next ones
 * stay decoded; the rest is freed at once.
 */
export interface Photo {
  readonly bitmap: ImageBitmap;
  /** Of the original. */
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

const kept = new Map<string, Promise<Photo>>();

/** Formats that can't be animated or drawn at any size, which need an <img>. */
export function isPhoto(file: ReviewFile): boolean {
  return file.kind === 'image' && /\.(jpe?g|jpe|jfif|png|bmp)$/i.test(file.name);
}

function keyOf(file: ReviewFile, { width, height }: Size): string {
  return `${file.id} ${file.modifiedAt} ${file.size} ${width}x${height}`;
}

export function loadPhoto(file: ReviewFile, room: Size, download = false): Promise<Photo> {
  const key = keyOf(file, room);
  const known = kept.get(key);
  if (known) return known;
  const photo = decode(contentUrl(file.id, download), room);
  kept.set(key, photo);
  // A failure isn't worth remembering: the file may only be locked right now.
  photo.catch(() => kept.delete(key));
  return photo;
}

/** Frees every photo except those of these files. */
export function keepPhotos(files: readonly ReviewFile[], room: Size): void {
  const wanted = new Set(files.map((file) => keyOf(file, room)));
  for (const [key, photo] of kept) {
    if (wanted.has(key)) continue;
    kept.delete(key);
    photo.then(({ bitmap }) => bitmap.close()).catch(() => {});
  }
}

async function decode(url: string, room: Size): Promise<Photo> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const original = await createImageBitmap(await response.blob());
  const { width, height } = original;
  const scale = fitScale({ width, height }, room);
  if (scale === 1) return { bitmap: original, width, height };
  const bitmap = await createImageBitmap(original, {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
    resizeQuality: 'high',
  });
  original.close();
  return { bitmap, width, height };
}

/** Never larger than the original. */
export function fitScale(photo: Size, room: Size): number {
  return Math.min(1, room.width / photo.width, room.height / photo.height);
}

/** The most pixels a photo can be shown with in this window. */
export function usePhotoRoom(): Size {
  const [room, setRoom] = useState(windowPixels);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const resized = () => {
      clearTimeout(timer);
      // Until dragging stops, the photo stretches; decoding each size would lag.
      timer = setTimeout(() => setRoom(windowPixels()), 200);
    };
    window.addEventListener('resize', resized);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', resized);
    };
  }, []);
  return room;
}

function windowPixels(): Size {
  return {
    width: Math.round(window.innerWidth * window.devicePixelRatio),
    height: Math.round(window.innerHeight * window.devicePixelRatio),
  };
}
