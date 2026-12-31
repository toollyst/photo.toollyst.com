import type { GradientField } from '../../core/paint/gradient-field';

/*
 * Where the gradient layer's colors fall over a `width` × `height`
 * picture: its field (`core/paint/gradient-field.ts`). Both engines paint from
 * it. Pure.
 */

type Values = {
  shape: string;
  angle: number;
  x: number;
  y: number;
  reach: number;
  moveX?: number;
  moveY?: number;
};

/**
 * Linear and reflected run along the angle through the picture's middle,
 * or where that was moved to, over `reach` of half the diagonal (linear
 * from its start back to its end); radial, angle and diamond grow from the center given, over
 * `reach` of the diagonal.
 */
export function gradientLayerField(
  values: Values,
  width: number,
  height: number,
): GradientField {
  const middle = values.shape === 'linear' || values.shape === 'reflected';
  const diagonal = Math.hypot(width, height);
  const reach = values.reach / 100;
  const share = Math.min(width, height) / 100;
  return {
    shape: values.shape as GradientField['shape'],
    cx: middle
      ? width / 2 + (values.moveX ?? 0) * share
      : (width * values.x) / 100,
    cy: middle
      ? height / 2 + (values.moveY ?? 0) * share
      : (height * values.y) / 100,
    direction: ((values.angle - 90) * Math.PI) / 180,
    length: middle ? (diagonal / 2) * reach : diagonal * reach,
  };
}
