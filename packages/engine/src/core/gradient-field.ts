/*
 * Gradients the canvas has no paint for, as Photoshop draws them: angle
 * (sweeping round a center from a direction), reflected (a linear one
 * mirrored about its middle) and diamond (squares turned to the direction,
 * growing from a center). Each point's place along the gradient (0–1),
 * then its color from a ramp of the gradient's colors. Pure.
 */

export const FIELD_SHAPES = ['angle', 'reflected', 'diamond'] as const;
export type FieldShape = (typeof FIELD_SHAPES)[number];

export const isFieldShape = (shape: unknown): shape is FieldShape =>
  FIELD_SHAPES.includes(shape as FieldShape);

export type GradientField = {
  /** The canvas's own two too, for a gradient whose colors are a ramp (a noise gradient). */
  shape: FieldShape | 'linear' | 'radial';
  /** Its center, in pixels. */
  cx: number;
  cy: number;
  /** The direction it runs (angle: where it starts), radians, clockwise from the right as the canvas turns. */
  direction: number;
  /** Pixels from the center to the end color (reflected, diamond, radial; linear runs as far back to its start). */
  length: number;
};

/** Where a point is along the gradient: 0 its start color, 1 its end. */
export function fieldAt(field: GradientField, x: number, y: number): number {
  const dx = x - field.cx;
  const dy = y - field.cy;
  const cos = Math.cos(field.direction);
  const sin = Math.sin(field.direction);
  if (field.shape === 'angle') {
    const turn = Math.atan2(dy, dx) - field.direction;
    const twoPi = Math.PI * 2;
    return (((turn % twoPi) + twoPi) % twoPi) / twoPi;
  }
  const along = dx * cos + dy * sin;
  const length = Math.max(1e-6, field.length);
  if (field.shape === 'radial') return Math.min(1, Math.hypot(dx, dy) / length);
  if (field.shape === 'linear')
    return Math.max(0, Math.min(1, (along / length + 1) / 2));
  if (field.shape === 'reflected') return Math.min(1, Math.abs(along) / length);
  const across = -dx * sin + dy * cos;
  return Math.min(1, (Math.abs(along) + Math.abs(across)) / length);
}

/**
 * Paints the field over RGBA `data` (`width` × `height`), each pixel the
 * ramp's color at its place: the ramp 256 straight RGBA colors, start to
 * end. Pixel centers are sampled.
 */
export function paintField(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  field: GradientField,
  ramp: Uint8ClampedArray,
) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = fieldAt(field, x + 0.5, y + 0.5);
      const from = Math.min(255, Math.round(t * 255)) * 4;
      const to = (y * width + x) * 4;
      data[to] = ramp[from];
      data[to + 1] = ramp[from + 1];
      data[to + 2] = ramp[from + 2];
      data[to + 3] = ramp[from + 3];
    }
  }
}
