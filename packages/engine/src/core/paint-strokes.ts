import { strokeDabs } from '../brush/dabs';
import type { Stroke } from './types';

type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** A blur has faded out this many times its sigma away. */
const FADED = 3.5;
/** The thinnest a pen makes a stroke, of its brush. */
const LEAST = 0.02;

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
 */
export function paintStrokes(
  context: Context,
  strokes: readonly Stroke[],
  width: number,
  height: number,
  { boxed = false }: { boxed?: boolean } = {},
) {
  const side = Math.min(width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.brush && isLaidInDabs(stroke)) {
      layDabs(context, stroke, width, height);
      continue;
    }
    const size = (stroke.size / 100) * side;
    context.fillStyle = stroke.color ?? '#000';
    context.strokeStyle = stroke.color ?? '#000';
    const blur = stroke.soft ? ((size / 2) * stroke.soft) / 100 / 2 : 0;
    const within = boxed && blur > 0;
    if (within) {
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
    if (within) context.restore();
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
) {
  const side = Math.min(width, height);
  const size = (stroke.size / 100) * side;
  const soft = stroke.soft ?? 0;
  const blur = ((size / 2) * soft) / 100 / 2;
  const box = boxOf(stroke, size / 2 + FADED * blur + 2, width, height);
  const cut = {
    x: Math.max(box.x, 0),
    y: Math.max(box.y, 0),
    right: Math.min(box.x + box.width, Math.ceil(width)),
    bottom: Math.min(box.y + box.height, Math.ceil(height)),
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
  for (const { x, y, size: wide, alpha } of dabs) {
    const scale = wide / Math.max(0.5, size);
    laid.globalAlpha = alpha;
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
