import type { Size } from '../../core/types';
import type { PropsOf } from '../../schema';
import { colorRange } from '../../selection/range';
import type { Pixels } from '../../stack/panorama';
import type { contentAwareScale } from './spec';

/*
 * What Content-aware Scale makes of a picture, for both engines: the
 * size asked, how much of the way there the seams carry it, and what
 * keeps skin whole. Pure.
 */

/** Doubled seams carry the picture this much wider at most; plain scaling the rest. */
const MOST = 1.5;

/**
 * The size asked (`to`) and the size the seams make (`carved`; plain
 * scaling makes the rest). Null when the picture stays as it is.
 */
export function seamPlan(
  input: Size,
  props: PropsOf<typeof contentAwareScale.props>,
): { to: Size; carved: Size } | null {
  const { width, height } = input;
  const to = {
    width: Math.max(1, Math.round((width * props.width) / 100)),
    height: Math.max(1, Math.round((height * props.height) / 100)),
  };
  if (to.width === width && to.height === height) return null;
  const share = props.amount / 100;
  const aware = (from: number, target: number) =>
    Math.max(
      1,
      Math.round(Math.min(from * MOST, from + (target - from) * share)),
    );
  return {
    to,
    carved: { width: aware(width, to.width), height: aware(height, to.height) },
  };
}

/** Where skin is in a small copy, 0–1 a pixel: what Protect Skin Tones keeps. */
export const skinOf = ({ data, width, height }: Pixels) =>
  Float32Array.from(
    colorRange(data, width, height, {
      select: 'skin',
      colors: [],
      fuzziness: 40,
      low: 0,
      high: 100,
    }),
    (v) => v / 255,
  );
