/**
 * The optics of a glass panel: flat in the middle, with a rounded edge that bends
 * what is behind it. An SVG displacement filter does the bending; this works out
 * how far each point is moved.
 */

const REFRACTION = 1.5;
const SAMPLES = 128;

/**
 * How strongly light bends at each distance from the edge, from 0 (none) to 1.
 * Follows Snell's law for a surface shaped like a quarter of a squircle.
 */
export function edgeProfile(): number[] {
  const height = (t: number) => (1 - (1 - t) ** 4) ** 0.25;
  const bends = Array.from({ length: SAMPLES }, (_, i) => {
    const t = (i + 0.5) / SAMPLES;
    const slope = (height(Math.min(1, t + 0.001)) - height(Math.max(0, t - 0.001))) / 0.002;
    const incoming = Math.atan(slope);
    const inside = Math.asin(Math.sin(incoming) / REFRACTION);
    // Thicker glass carries the bent ray further.
    return height(t) * Math.tan(incoming - inside);
  });
  const strongest = Math.max(...bends);
  return bends.map((bend) => bend / strongest);
}

export interface LensShape {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  /** Width of the curved edge. */
  readonly edge: number;
  /** From 0 to 1: how much of the bending also reaches the flat middle. */
  readonly splay?: number;
  /** Enlarges the middle. Needs `reach`, the pixels that a full value moves a point. */
  readonly zoom?: number;
  readonly reach?: number;
}

/**
 * One pixel per point: red moves it sideways, green up or down, and the middle
 * value leaves it alone. The edge shows what lies further in, as a lens does.
 */
export function lensMap({
  width,
  height,
  radius,
  edge,
  splay = 0,
  zoom = 1,
  reach = 1,
}: LensShape): Uint8ClampedArray {
  const profile = edgeProfile();
  const pixels = new Uint8ClampedArray(width * height * 4);
  const corner = Math.min(radius, width / 2, height / 2);
  // To enlarge, each point shows something nearer to the middle.
  const pull = (1 - 1 / zoom) / Math.max(reach, 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fromCenterX = x + 0.5 - width / 2;
      const fromCenterY = y + 0.5 - height / 2;
      const cornerX = Math.abs(fromCenterX) - (width / 2 - corner);
      const cornerY = Math.abs(fromCenterY) - (height / 2 - corner);
      const outX = Math.max(cornerX, 0);
      const outY = Math.max(cornerY, 0);
      const length = Math.hypot(outX, outY);
      const depth = corner - length - Math.min(Math.max(cornerX, cornerY), 0);
      let bend = 0;
      if (depth > 0 && depth < edge) {
        bend = profile[Math.floor((depth / edge) * SAMPLES)] ?? 0;
      }
      // Weaker toward the middle, and nothing where opposite sides meet.
      const inner = Math.min(width, height) / 2;
      if (splay > 0 && depth > 0 && depth < inner) {
        bend = Math.max(bend, splay * 0.55 * (1 - depth / inner) ** 1.5);
      }
      // Straight out from the nearest edge.
      const flat = length === 0;
      const normalX = flat ? Number(cornerX > cornerY) : outX / length;
      const normalY = flat ? Number(cornerX <= cornerY) : outY / length;
      const index = (y * width + x) * 4;
      const shiftX = Math.sign(fromCenterX) * normalX * bend + fromCenterX * pull;
      const shiftY = Math.sign(fromCenterY) * normalY * bend + fromCenterY * pull;
      pixels[index] = 128 - Math.max(-1, Math.min(1, shiftX)) * 127;
      pixels[index + 1] = 128 - Math.max(-1, Math.min(1, shiftY)) * 127;
      pixels[index + 2] = 128;
      pixels[index + 3] = 255;
    }
  }
  return pixels;
}
