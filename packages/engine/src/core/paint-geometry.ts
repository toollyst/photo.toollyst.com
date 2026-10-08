/*
 * How filled and outlined artwork (shapes, paths) paints, worked out once
 * for every way it is drawn: the canvas (`layers/paint.ts`) and SVG
 * (`svg/vectors.ts`) both draw what these say, so they agree. Plain math,
 * in pixels around the box's middle (0, 0).
 */

/** What fills a w×h box. */
export type Fill =
  | { type: 'none' }
  | { type: 'color'; color: string }
  | {
      type: 'linear';
      from: string;
      to: string;
      /** From the first point to the second, across the box. */
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      type: 'radial';
      from: string;
      to: string;
      /** From the middle out to an ellipse touching the box's sides. */
      rx: number;
      ry: number;
    };

/** A layer's fill props, as shapes and paths have them. */
export type FillProps = {
  fillStyle: string;
  fill: string;
  fillEnd: string;
  fillAngle: number;
};

/**
 * The line a gradient runs along, across a w×h box centred on 0,0 at
 * `angle` degrees (0: left to right): far enough each way to reach the
 * box's corners.
 */
export function gradientLine(w: number, h: number, angle: number) {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const reach = Math.abs((w / 2) * cos) + Math.abs((h / 2) * sin);
  return {
    x1: -reach * cos,
    y1: -reach * sin,
    x2: reach * cos,
    y2: reach * sin,
  };
}

/** The fill of a w×h box by its props. */
export function fillOf(props: FillProps, w: number, h: number): Fill {
  if (props.fillStyle === 'gradient') {
    return {
      type: 'linear',
      from: props.fill,
      to: props.fillEnd,
      ...gradientLine(w, h, props.fillAngle),
    };
  }
  if (props.fillStyle === 'radial') {
    return {
      type: 'radial',
      from: props.fill,
      to: props.fillEnd,
      rx: w / 2,
      ry: h / 2,
    };
  }
  return props.fill === 'transparent'
    ? { type: 'none' }
    : { type: 'color', color: props.fill };
}

/**
 * Dashed or dotted lines `width` wide: the dash lengths (null: solid) and
 * the cap they need. Dots are near-zero dashes with round caps.
 */
export function dashPattern(
  dash: string,
  width: number,
): { dashes: number[] | null; round: boolean } {
  if (dash === 'dashed')
    return { dashes: [width * 3, width * 2], round: false };
  if (dash === 'dotted') return { dashes: [0.001, width * 2], round: true };
  return { dashes: null, round: false };
}
