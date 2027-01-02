import { type PathData, tracePath } from '../../core/path/vector-path';
import type { Line, Rect } from '../../core/types';
import { anywhere, blurredWithin, type Within } from '../blur';

// Brush strokes: the window draws them the same (the history brush).
export { paintStrokes } from '../../core/brush/paint-strokes';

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
 * A drawn mask's soft edge (`feather`, % of the short side, 0 for none),
 * inversion, and how much it hides (`density`, %), as layer masks and area
 * selections take them: the canvas to use from then on, and the box all of
 * it is in where that was seen.
 */
export function softenAndInvert(
  canvas: OffscreenCanvas,
  feather: number,
  inverted: boolean,
  density = 100,
): Within {
  const sigma = (Math.min(canvas.width, canvas.height) * feather) / 200;
  const out = feather > 0 ? blurredWithin(canvas, sigma) : anywhere(canvas);
  if (!inverted && density >= 100) return out;
  const context = out.canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  if (inverted) invert(context);
  if (density < 100) thin(context, density / 100);
  return anywhere(out.canvas);
}

/** Lets what is clear show by what `density` (0–1) leaves of it. */
function thin(context: OffscreenCanvasRenderingContext2D, density: number) {
  context.save();
  context.globalCompositeOperation = 'destination-over';
  context.globalAlpha = 1 - density;
  context.fillStyle = '#000';
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}

/** Turns clear into opaque and opaque into clear. */
export function invert(context: OffscreenCanvasRenderingContext2D) {
  context.save();
  context.globalCompositeOperation = 'xor';
  context.fillStyle = '#000';
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}
