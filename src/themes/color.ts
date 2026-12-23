/** Color math. Themes are written in OKLCH, where equal steps look equal. */

export type Rgb = readonly [number, number, number];

/** Lightness 0 to 1, chroma from 0 (gray) to about 0.3, hue in degrees. */
export function fromOklch(lightness: number, chroma: number, hue: number): Rgb {
  // Screens can't show every combination. Less color looks right; a clipped
  // channel would shift the hue instead.
  let available = chroma;
  for (;;) {
    const linear = toLinear(lightness, available, hue);
    if (available <= 0 || linear.every((channel) => channel >= -0.0005 && channel <= 1.0005)) {
      return linear.map((channel) => {
        const value = Math.min(1, Math.max(0, channel));
        const encoded = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
        return Math.round(encoded * 255);
      }) as unknown as Rgb;
    }
    available = Math.max(0, available - 0.004);
  }
}

function toLinear(lightness: number, chroma: number, hue: number): number[] {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The reverse of `fromOklch`: lightness, chroma and hue. */
export function toOklch(color: Rgb): [lightness: number, chroma: number, hue: number] {
  const [r = 0, g = 0, b = 0] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const second = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = (Math.atan2(second, a) * 180) / Math.PI;
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  return [lightness, Math.hypot(a, second), (hue + 360) % 360];
}

function luminance(color: Rgb): number {
  const [r = 0, g = 0, b = 0] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function mix(top: Rgb, bottom: Rgb, opacity: number): Rgb {
  return top.map((channel, i) => channel * opacity + (bottom[i] ?? 0) * (1 - opacity)) as never;
}

export function css([r, g, b]: Rgb, opacity = 1): string {
  const channels = [r, g, b].map(Math.round).join(' ');
  return opacity === 1 ? `rgb(${channels})` : `rgb(${channels} / ${opacity})`;
}
