import type { Stroke } from './types';

/**
 * Draws brush strokes (0–1 points, sizes in % of the short side), in their
 * own color or black, erasing where a stroke erases, by as much as each
 * `cover`s. A soft stroke's edge fades over up to half its width.
 */
export function paintStrokes(
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  strokes: readonly Stroke[],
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
    context.globalAlpha = (stroke.cover ?? 100) / 100;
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
  context.globalAlpha = 1;
}
