/** Which theme glass should use to suit what lies beneath it. */
export type Tone = 'light' | 'dark';

export interface Tones {
  readonly top: Tone;
  readonly bottom: Tone;
  /** Tint that the action bar needs, if it was measured. */
  readonly tint?: number | undefined;
  /** How strong the bar's shadow should be. */
  readonly shade?: number;
}

/**
 * Judges a small picture's upper and lower part. Both themes stay readable over
 * anything, so this is about looking right, not about contrast.
 */
export function tonesOf(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  /** How the picture shows: `opacity` of it, over something this bright (0 to 255). */
  { opacity, over }: { opacity: number; over: number } = { opacity: 1, over: 0 },
): Tones {
  const part = Math.max(1, Math.round(height / 5));
  const brightness = (fromRow: number) => {
    let sum = 0;
    for (let i = fromRow * width * 4; i < (fromRow + part) * width * 4; i += 4) {
      sum += 0.299 * (pixels[i] ?? 0) + 0.587 * (pixels[i + 1] ?? 0) + 0.114 * (pixels[i + 2] ?? 0);
    }
    return (sum / (part * width)) * opacity + over * (1 - opacity);
  };
  const tone = (fromRow: number): Tone => (brightness(fromRow) > 140 ? 'light' : 'dark');
  return { top: tone(0), bottom: tone(height - part) };
}
