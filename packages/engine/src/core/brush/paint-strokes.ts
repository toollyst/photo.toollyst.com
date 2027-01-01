import { strokeDabs } from '../../brush/dabs';
import type { Rect, Stroke } from '../types';

type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** A blur has faded out this many times its sigma away. */
const FADED = 3.5;
/** The thinnest a pen makes a stroke, of its brush. */
const LEAST = 0.02;

/**
 * How wide a blur is worked out, in pixels, where a wider one is asked for:
 * seven pixels for each of the three boxes a browser blurs with, as good a
 * bell as theirs for any wider one.
 */
const SMALL_BLUR = 3.7;
/** Not worth it for a blur hardly wider than that. */
const LEAST_SMALLER = 0.7;
/** What is empty of a stroke's box is passed over by squares of this many pixels. */
const SQUARE = 256;

/** How a stroke's dabs lie, of the brush: close enough that they make one line. */
const SPACING = 10;

/**
 * Draws brush strokes (0–1 points, sizes in % of the short side), in their
 * own color or black, erasing where a stroke erases, by as much as each
 * `cover`s. A soft stroke's edge fades over up to half its width. One with a
 * pen's pressure is as wide as it was pressed; one with a brush of less
 * than full flow is laid as its dabs, which build up where they overlap,
 * never past `cover`. `boxed`: a soft stroke is worked out only where it
 * is, not over the whole canvas (a level off here and there where it ends).
 * `within`: the part of the picture that is wanted, of one drawn far larger
 * than what shows of it.
 */
export function paintStrokes(
  context: Context,
  strokes: readonly Stroke[],
  width: number,
  height: number,
  { boxed = false, within }: { boxed?: boolean; within?: Rect } = {},
) {
  const side = Math.min(width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.brush && isLaidInDabs(stroke)) {
      layDabs(context, stroke, width, height, within);
      continue;
    }
    const size = (stroke.size / 100) * side;
    if (boxed && paintSoftly(context, stroke, size, width, height)) continue;
    context.fillStyle = stroke.color ?? '#000';
    context.strokeStyle = stroke.color ?? '#000';
    const blur = stroke.soft ? ((size / 2) * stroke.soft) / 100 / 2 : 0;
    const cut = boxed && blur > 0;
    if (cut) {
      context.save();
      const box = boxOf(stroke, size / 2 + FADED * blur + 2, width, height);
      context.beginPath();
      context.rect(box.x, box.y, box.width, box.height);
      context.clip();
    }
    context.filter = stroke.soft ? `blur(${blur}px)` : 'none';
    context.globalCompositeOperation = stroke.erase
      ? 'destination-out'
      : 'source-over';
    context.globalAlpha = (stroke.cover ?? 100) / 100;
    drawWay(context, stroke, size, width, height);
    if (cut) context.restore();
  }
  context.globalCompositeOperation = 'source-over';
  context.filter = 'none';
  context.globalAlpha = 1;
}

/** The whole pixels a stroke's way is in, `reach` round it. */
function boxOf(
  { points }: Stroke,
  reach: number,
  width: number,
  height: number,
) {
  let [left, top] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  let [right, bottom] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let i = 0; i + 1 < points.length; i += 2) {
    left = Math.min(left, points[i] * width);
    right = Math.max(right, points[i] * width);
    top = Math.min(top, points[i + 1] * height);
    bottom = Math.max(bottom, points[i + 1] * height);
  }
  const x = Math.floor(left - reach);
  const y = Math.floor(top - reach);
  return {
    x,
    y,
    width: Math.ceil(right + reach) - x,
    height: Math.ceil(bottom + reach) - y,
  };
}

/** One stroke's line, `size` pixels wide, as wide at each point as a pen pressed there. */
function drawWay(
  context: Context,
  { points, pressure, brush }: Stroke,
  size: number,
  width: number,
  height: number,
) {
  if (pressure && !brush) {
    context.beginPath();
    taper(context, points, pressure, size / 2, width, height);
    context.fill();
    return;
  }
  if (points.length === 2) {
    context.beginPath();
    context.arc(
      points[0] * width,
      points[1] * height,
      size / 2,
      0,
      Math.PI * 2,
    );
    context.fill();
    return;
  }
  context.lineWidth = size;
  context.beginPath();
  context.moveTo(points[0] * width, points[1] * height);
  for (let i = 2; i < points.length; i += 2) {
    context.lineTo(points[i] * width, points[i + 1] * height);
  }
  context.stroke();
}

/**
 * One soft stroke where it is: its blur worked out on a small copy, which is
 * laid only on what the stroke reaches (an eighth of the time for one across
 * a photo of 24 MP; its fade is within a level of the whole blur nearly
 * everywhere). False when it isn't soft by enough pixels for that.
 */
function paintSoftly(
  context: Context,
  stroke: Stroke,
  size: number,
  width: number,
  height: number,
): boolean {
  const blur = ((size / 2) * (stroke.soft ?? 0)) / 100 / 2;
  const scale = SMALL_BLUR / blur;
  if (scale > LEAST_SMALLER) return false;
  const fade = FADED * blur + 2;
  const reach = size / 2 + fade;
  // Only what is on the canvas, and what fades into it.
  const box = boxOf(stroke, reach, width, height);
  const { a, d, e, f } = context.getTransform();
  const left = Math.max(box.x, Math.floor(-e / a - fade));
  const top = Math.max(box.y, Math.floor(-f / d - fade));
  const right = Math.min(
    box.x + box.width,
    Math.ceil((context.canvas.width - e) / a + fade),
  );
  const bottom = Math.min(
    box.y + box.height,
    Math.ceil((context.canvas.height - f) / d + fade),
  );
  if (right <= left || bottom <= top) return true;

  // A pixel round it, so its edge is smoothed into nothing.
  const wide = Math.ceil((right - left) * scale) + 2;
  const high = Math.ceil((bottom - top) * scale) + 2;
  const small = new OffscreenCanvas(wide, high);
  const drawn = small.getContext('2d');
  if (!drawn) return false;
  drawn.lineCap = 'round';
  drawn.lineJoin = 'round';
  drawn.fillStyle = stroke.color ?? '#000';
  drawn.strokeStyle = stroke.color ?? '#000';
  drawn.filter = `blur(${SMALL_BLUR}px)`;
  drawn.setTransform(scale, 0, 0, scale, 1 - left * scale, 1 - top * scale);
  drawWay(drawn, stroke, size, width, height);

  context.save();
  context.beginPath();
  for (let y = top; y < bottom; y += SQUARE) {
    for (let x = left; x < right; x += SQUARE) {
      if (reaches(stroke, reach, x, y, width, height)) {
        context.rect(x, y, SQUARE, SQUARE);
      }
    }
  }
  context.clip();
  context.filter = 'none';
  context.globalCompositeOperation = stroke.erase
    ? 'destination-out'
    : 'source-over';
  context.globalAlpha = (stroke.cover ?? 100) / 100;
  context.imageSmoothingEnabled = true;
  // As smooth as the blur is, a straight line between its pixels is within a
  // quarter of a level of it, and many times as quick.
  context.imageSmoothingQuality = 'low';
  context.drawImage(
    small,
    left - 1 / scale,
    top - 1 / scale,
    wide / scale,
    high / scale,
  );
  context.restore();
  return true;
}

/** Whether a stroke comes within `reach` of the square of pixels at `x`, `y`. */
function reaches(
  { points }: Stroke,
  reach: number,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const last = points.length - 2;
  for (let i = 0; i <= last; i += 2) {
    const to = Math.min(i + 2, last);
    const [x1, x2] = [points[i] * width, points[to] * width];
    const [y1, y2] = [points[i + 1] * height, points[to + 1] * height];
    if (
      Math.max(x1, x2) + reach > x &&
      Math.min(x1, x2) - reach < x + SQUARE &&
      Math.max(y1, y2) + reach > y &&
      Math.min(y1, y2) - reach < y + SQUARE
    ) {
      return true;
    }
  }
  return false;
}

/** Adds a line whose width changes along it to the path: a disc at each point, and what lies between each two. */
export function taper(
  context: Pick<Context, 'moveTo' | 'lineTo' | 'arc' | 'closePath'>,
  points: readonly number[],
  pressure: readonly number[],
  radius: number,
  width: number,
  height: number,
) {
  const at = (i: number) => ({
    x: points[i * 2] * width,
    y: points[i * 2 + 1] * height,
    r: radius * Math.max(LEAST, pressure[i] ?? 1),
  });
  const count = points.length >> 1;
  let from = at(0);
  for (let i = 0; i < count; i++) {
    const to = at(i);
    context.moveTo(to.x + to.r, to.y);
    context.arc(to.x, to.y, to.r, 0, Math.PI * 2);
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    if (far > Math.abs(from.r - to.r)) {
      // The lines that touch both discs, wound as the discs are.
      const heading = Math.atan2(to.y - from.y, to.x - from.x);
      const lean = Math.acos((from.r - to.r) / far);
      const edge = (disc: typeof from, side: 1 | -1) =>
        [
          disc.x + disc.r * Math.cos(heading + side * lean),
          disc.y + disc.r * Math.sin(heading + side * lean),
        ] as const;
      context.moveTo(...edge(from, -1));
      context.lineTo(...edge(to, -1));
      context.lineTo(...edge(to, 1));
      context.lineTo(...edge(from, 1));
      context.closePath();
    }
    from = to;
  }
}

/** Whether a stroke's brush lays paint that builds up along it. */
const isLaidInDabs = ({ brush }: Stroke) =>
  !!brush && ((brush.flow ?? 100) < 100 || !!brush.pressureOpacity);

/** One stroke as its dabs, laid on a canvas of its own first: together they cover no more than the stroke does. */
function layDabs(
  context: Context,
  stroke: Stroke,
  width: number,
  height: number,
  within: Rect = { x: 0, y: 0, width, height },
) {
  const side = Math.min(width, height);
  const size = (stroke.size / 100) * side;
  const soft = stroke.soft ?? 0;
  const blur = ((size / 2) * soft) / 100 / 2;
  const box = boxOf(stroke, size / 2 + FADED * blur + 2, width, height);
  const cut = {
    x: Math.max(box.x, Math.floor(within.x)),
    y: Math.max(box.y, Math.floor(within.y)),
    right: Math.min(box.x + box.width, Math.ceil(within.x + within.width)),
    bottom: Math.min(box.y + box.height, Math.ceil(within.y + within.height)),
  };
  if (cut.right <= cut.x || cut.bottom <= cut.y) return;
  const own = new OffscreenCanvas(cut.right - cut.x, cut.bottom - cut.y);
  const laid = own.getContext('2d');
  const reach = Math.ceil(size / 2 + FADED * blur) + 1;
  const tip = new OffscreenCanvas(reach * 2, reach * 2);
  const drawn = tip.getContext('2d');
  if (!laid || !drawn) return;
  drawn.fillStyle = stroke.color ?? '#000';
  if (blur) drawn.filter = `blur(${blur}px)`;
  drawn.beginPath();
  drawn.arc(reach, reach, size / 2, 0, Math.PI * 2);
  drawn.fill();
  laid.translate(-cut.x, -cut.y);
  laid.imageSmoothingQuality = 'high';
  const dabs = strokeDabs(
    { ...stroke, brush: { spacing: SPACING, ...stroke.brush } },
    width,
    height,
  );
  // Pressed half as hard at full flow it covers half, however many of its
  // dabs lie over one another there.
  const spacing = (stroke.brush?.spacing ?? SPACING) / 100;
  const evens = (stroke.brush?.flow ?? 100) >= 100 && dabs.length > 1;
  for (const { x, y, size: wide, alpha } of dabs) {
    const scale = wide / Math.max(0.5, size);
    laid.globalAlpha = evens ? 1 - (1 - alpha) ** spacing : alpha;
    laid.drawImage(
      tip,
      x - reach * scale,
      y - reach * scale,
      2 * reach * scale,
      2 * reach * scale,
    );
  }
  context.filter = 'none';
  context.globalCompositeOperation = stroke.erase
    ? 'destination-out'
    : 'source-over';
  context.globalAlpha = (stroke.cover ?? 100) / 100;
  context.drawImage(own, cut.x, cut.y);
}
