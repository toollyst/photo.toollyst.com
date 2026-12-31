import { type PathData, tracePath } from '../../core/path/vector-path';
import type { Line, Rect, Stroke } from '../../core/types';
import { blurCanvas } from '../blur';

/*
 * Worker only. The shapes masks and area selections are drawn from, in
 * black on a canvas (opaque where they are), and the soft edge and
 * inversion both take: what `mask.ts` and `area.ts` share.
 */

/** Fills a path in 0–1 units of a width × height picture, nonzero. */
export function fillPath(
  context: OffscreenCanvasRenderingContext2D,
  path: PathData,
  width: number,
  height: number,
) {
  const outline = new Path2D();
  tracePath(outline, path, (point) => ({
    x: point.x * width,
    y: point.y * height,
  }));
  context.fill(outline, 'nonzero');
}

/**
 * Draws brush strokes (0–1 points, sizes in % of the short side), in their
 * own color or black, erasing where a stroke erases. A soft stroke's edge
 * fades over up to half its width.
 */
export function paintStrokes(
  context: OffscreenCanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
) {
  const side = Math.min(width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    const size = (stroke.size / 100) * side;
    context.fillStyle = stroke.color ?? '#000';
    context.strokeStyle = stroke.color ?? '#000';
    context.filter = stroke.soft
      ? `blur(${((size / 2) * stroke.soft) / 100 / 2}px)`
      : 'none';
    context.globalCompositeOperation = stroke.erase
      ? 'destination-out'
      : 'source-over';
    const { points } = stroke;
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
      continue;
    }
    context.lineWidth = size;
    context.beginPath();
    context.moveTo(points[0] * width, points[1] * height);
    for (let i = 2; i < points.length; i += 2) {
      context.lineTo(points[i] * width, points[i + 1] * height);
    }
    context.stroke();
  }
  context.globalCompositeOperation = 'source-over';
  context.filter = 'none';
}

/** All in at the line's first point (0–1 units), fading out at its second. */
export function fillLinear(
  context: OffscreenCanvasRenderingContext2D,
  { x1, y1, x2, y2 }: Line,
  width: number,
  height: number,
) {
  const gradient = context.createLinearGradient(
    x1 * width,
    y1 * height,
    x2 * width,
    y2 * height,
  );
  gradient.addColorStop(0, 'rgb(0 0 0 / 1)');
  gradient.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
}

/**
 * The ellipse in `box` (0–1 units), all in toward its middle and fading
 * out over its outer `feather` % (0–100), as Lightroom's radial gradient.
 */
export function fillRadial(
  context: OffscreenCanvasRenderingContext2D,
  box: Rect,
  feather: number,
  width: number,
  height: number,
) {
  const rx = (box.width / 2) * width;
  const ry = (box.height / 2) * height;
  if (!(rx > 0 && ry > 0)) return;
  context.save();
  context.translate(
    (box.x + box.width / 2) * width,
    (box.y + box.height / 2) * height,
  );
  context.scale(rx, ry);
  const inner = Math.min(0.999, Math.max(0, 1 - feather / 100));
  const gradient = context.createRadialGradient(0, 0, inner, 0, 0, 1);
  gradient.addColorStop(0, 'rgb(0 0 0 / 1)');
  gradient.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(0, 0, 1, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/**
 * Fills a box (0–1 units of a width × height picture) or the ellipse in it,
 * in black: rect and ellipse masks and area shapes.
 */
export function fillBox(
  context: OffscreenCanvasRenderingContext2D,
  kind: 'rect' | 'ellipse',
  box: Rect,
  width: number,
  height: number,
) {
  const { x, y, width: w, height: h } = box;
  context.fillStyle = '#000';
  context.beginPath();
  if (kind === 'ellipse') {
    context.ellipse(
      (x + w / 2) * width,
      (y + h / 2) * height,
      (w / 2) * width,
      (h / 2) * height,
      0,
      0,
      Math.PI * 2,
    );
  } else {
    context.rect(x * width, y * height, w * width, h * height);
  }
  context.fill();
}

/**
 * A drawn mask's soft edge (`feather`, % of the short side, 0 for none) and
 * inversion, as layer masks and area selections both take them: the canvas
 * to use from then on.
 */
export function softenAndInvert(
  canvas: OffscreenCanvas,
  feather: number,
  inverted: boolean,
): OffscreenCanvas {
  let out = canvas;
  if (feather > 0) {
    const sigma = (Math.min(canvas.width, canvas.height) * feather) / 200;
    out = blurCanvas(canvas, sigma);
  }
  const context = out.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  if (inverted) invert(context);
  return out;
}

/** Turns clear into opaque and opaque into clear. */
export function invert(context: OffscreenCanvasRenderingContext2D) {
  context.save();
  context.globalCompositeOperation = 'xor';
  context.fillStyle = '#000';
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}
