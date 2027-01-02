import { gradientLine } from '../core/paint/paint-geometry';
import type { PathXY } from '../core/path/vector-path';
import type { Size } from '../core/types';
import { gradientLayerField } from './gradient/field';
import { gradedFill, turnedFill } from './radial-fill';

/*
 * A gradient by its line, as a hand has hold of it over the picture: where
 * its first color is and where its last, and the values a layer keeps when
 * they are put elsewhere. For the fill of a shape or path (its box) and for
 * a gradient layer (the whole picture). In pixels from the middle of the
 * box, before it is turned. Pure.
 */

type Values = Record<string, unknown>;

export type GradientHandles = {
  /**
   * What the line does: both ends free (`linear`); from the middle out,
   * any way round (`around`: radial) or its own way (`turned`: diamond,
   * reflected); or its direction alone (`angle`).
   */
  kind: 'linear' | 'around' | 'turned' | 'angle';
  /** A radial fill that stays a circle in any box. */
  circle?: boolean;
  /** Where the first color is, or the middle it grows from. */
  from: PathXY;
  /** Where the last color is. */
  to: PathXY;
  /** Where a radial fill's first color is, when that can be moved off its middle. */
  focus?: PathXY;
};

const num = (values: Values, key: string, fallback: number) => {
  const value = values[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
/** Kept to a thousandth: finer than a pixel of any picture. */
const fine = (value: number) => Math.round(value * 1000) / 1000;
const degrees = (radians: number) =>
  fine((((radians * 180) / Math.PI) % 360) + 360) % 360;
/** Past the edge a focal point would turn the gradient inside out. */
const MOST_FOCUS = 99;

/** How far a direction angle's end is drawn from the middle, of the diagonal. */
const ANGLE_AT = 0.2;

/** The line of a shape's or path's gradient fill; null when it has none by a line. */
export function fillHandles(
  values: Values,
  { width, height }: Size,
): GradientHandles | null {
  if (values.fillStyle === 'gradient') {
    const line = gradientLine(
      width,
      height,
      num(values, 'fillAngle', 90),
      num(values, 'fillFrom', 0) / 100,
      num(values, 'fillTo', 100) / 100,
    );
    return {
      kind: 'linear',
      from: { x: line.x1, y: line.y1 },
      to: { x: line.x2, y: line.y2 },
    };
  }
  if (!gradedFill(values)) return null;
  const reach = num(values, 'fillRadius', 100) / 100;
  const from = {
    x: (num(values, 'fillCenterX', 50) / 100 - 0.5) * width,
    y: (num(values, 'fillCenterY', 50) / 100 - 0.5) * height,
  };
  const round = (Math.max(width, height) / 2) * reach;
  if (turnedFill(values)) {
    const kind = values.fillStyle === 'angle' ? 'angle' : 'turned';
    const angle = (num(values, 'fillAngle', 90) * Math.PI) / 180;
    const long =
      kind === 'angle' ? Math.hypot(width, height) * ANGLE_AT : round;
    return {
      kind,
      from,
      to: {
        x: from.x + Math.cos(angle) * long,
        y: from.y + Math.sin(angle) * long,
      },
    };
  }
  const circle = values.fillRound === true;
  const [rx, ry] = circle
    ? [round, round]
    : [(width / 2) * reach, (height / 2) * reach];
  return {
    kind: 'around',
    ...(circle && { circle }),
    from,
    to: { x: from.x + rx, y: from.y },
    focus: {
      x: from.x + (rx * num(values, 'fillFocusX', 0)) / 100,
      y: from.y + (ry * num(values, 'fillFocusY', 0)) / 100,
    },
  };
}

/** What a shape or path keeps for its gradient to run along `line`. */
export function fillHandleValues(
  { kind, circle, from, to, focus }: GradientHandles,
  { width, height }: Size,
): Values {
  if (kind === 'linear') {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const reach = Math.abs((width / 2) * cos) + Math.abs((height / 2) * sin);
    // Only where along its direction each end is shows.
    const along = ({ x, y }: PathXY) =>
      fine((((x * cos + y * sin) / (reach || 1) + 1) / 2) * 100);
    return {
      fillAngle: degrees(angle),
      fillFrom: along(from),
      fillTo: along(to),
    };
  }
  const middle = {
    fillCenterX: fine((from.x / width + 0.5) * 100),
    fillCenterY: fine((from.y / height + 0.5) * 100),
  };
  if (kind === 'angle' || kind === 'turned') {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const long = Math.hypot(dx, dy) / (Math.max(width, height) / 2 || 1);
    return {
      ...middle,
      fillAngle: degrees(Math.atan2(dy, dx)),
      ...(kind === 'turned' && {
        fillRadius: fine(Math.min(400, Math.max(0.1, long * 100))),
      }),
    };
  }
  const half = Math.max(width, height) / 2 || 1;
  const [w, h] = circle ? [half, half] : [width / 2 || 1, height / 2 || 1];
  const reach = Math.hypot((to.x - from.x) / w, (to.y - from.y) / h);
  const radius = Math.min(400, Math.max(1, reach * 100));
  let fx = focus ? ((focus.x - from.x) / w / radius) * 10_000 : 0;
  let fy = focus ? ((focus.y - from.y) / h / radius) * 10_000 : 0;
  const out = Math.hypot(fx, fy);
  if (out > MOST_FOCUS) {
    fx *= MOST_FOCUS / out;
    fy *= MOST_FOCUS / out;
  }
  return {
    ...middle,
    fillRadius: fine(radius),
    fillFocusX: fine(fx),
    fillFocusY: fine(fy),
  };
}

const KINDS: Record<string, GradientHandles['kind']> = {
  linear: 'linear',
  radial: 'around',
  angle: 'angle',
};

/** The line of a gradient layer over a picture. */
export function layerHandles(values: Values, picture: Size): GradientHandles {
  const shape = String(values.shape ?? 'linear');
  const field = gradientLayerField(
    {
      shape,
      angle: num(values, 'angle', 90),
      x: num(values, 'x', 0),
      y: num(values, 'y', 0),
      reach: num(values, 'reach', 70),
      moveX: num(values, 'moveX', 0),
      moveY: num(values, 'moveY', 0),
    },
    picture.width,
    picture.height,
  );
  const kind = KINDS[shape] ?? 'turned';
  const length =
    kind === 'angle'
      ? Math.hypot(picture.width, picture.height) * ANGLE_AT
      : field.length;
  const middle = {
    x: field.cx - picture.width / 2,
    y: field.cy - picture.height / 2,
  };
  const [dx, dy] = [
    Math.cos(field.direction) * length,
    Math.sin(field.direction) * length,
  ];
  return {
    kind,
    from:
      kind === 'linear'
        ? { x: middle.x - dx, y: middle.y - dy }
        : { ...middle },
    to: { x: middle.x + dx, y: middle.y + dy },
  };
}

/** What a gradient layer keeps for its gradient to run along `line`. */
export function layerHandleValues(
  values: Values,
  { kind, from, to }: GradientHandles,
  { width, height }: Size,
): Values {
  const diagonal = Math.hypot(width, height) || 1;
  const share = Math.min(width, height) / 100 || 1;
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  // Straight up is 0, clockwise.
  const angle = degrees(Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2);
  const reflected = values.shape === 'reflected';
  const middle =
    kind === 'linear'
      ? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
      : from;
  const reach = (100 * long) / (reflected ? diagonal / 2 : diagonal);
  return {
    ...(kind === 'linear' || reflected
      ? { moveX: fine(middle.x / share), moveY: fine(middle.y / share) }
      : {
          x: fine((middle.x / width + 0.5) * 100),
          y: fine((middle.y / height + 0.5) * 100),
        }),
    ...(kind === 'around' ? {} : { angle }),
    ...(kind === 'angle' ? {} : { reach: fine(reach) }),
  };
}
