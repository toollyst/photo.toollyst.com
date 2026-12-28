import type { Size } from '@photo/engine';

/** An eye a flash lit: its pupil's middle and size in pixels. */
export type LitPupil = {
  x: number;
  y: number;
  r: number;
  /** A person's red by default; a pet's shine otherwise. */
  color?: readonly [number, number, number];
};

const SKIN = [214, 160, 130] as const;
const IRIS = [92, 62, 44] as const;
const RED = [205, 40, 44] as const;

/** A square of a picture of skin with those pupils on it, as `PhotoPorts.around` gives it. */
export function litPupils(
  pupils: readonly LitPupil[],
  of: Size,
  { x, y, side }: { x: number; y: number; side: number },
) {
  const left = Math.max(0, Math.floor(x - side / 2));
  const top = Math.max(0, Math.floor(y - side / 2));
  const width = Math.max(1, Math.min(of.width, Math.ceil(x + side / 2)) - left);
  const height = Math.max(
    1,
    Math.min(of.height, Math.ceil(y + side / 2)) - top,
  );
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let color: readonly number[] = SKIN;
      for (const each of pupils) {
        const d = Math.hypot(left + i + 0.5 - each.x, top + j + 0.5 - each.y);
        if (d < each.r) color = each.color ?? RED;
        else if (d < 2 * each.r) color = IRIS;
      }
      data.set([...color, 255], (j * width + i) * 4);
    }
  }
  return { x: left, y: top, width, height, data, of };
}
