import {
  type AreaDraw,
  type AreaJob,
  type AreaShapeJob,
  paintStrokes,
  type Rect,
  type Size,
} from '@photo/engine';

/*
 * How much of a picture an area covers, told in the window when it is made
 * of brush strokes and boxes alone: a stroke needn't wait for the photo to
 * be calculated to know what of a hole it is inside of.
 */

/** Alpha (0–255) from which a fill draws a pixel. */
const FILLED = 4;
/** At most this many pixels a side are drawn to tell. */
const SIDE = 2048;

type Box = { x: number; y: number; right: number; bottom: number };

const OPS: Record<string, GlobalCompositeOperation> = {
  add: 'source-over',
  subtract: 'destination-out',
  intersect: 'destination-in',
};

/** Whether a list of parts is just put together: nothing about all of it is softened, turned round or refined. */
const isPlain = ({ feather, invert, modify }: Omit<AreaDraw, 'parts'>) =>
  !feather && !invert && !modify?.length;

/** The pixels a shape is in, its soft edges with it; null when it isn't one that is told here. */
function boxOf(shape: AreaShapeJob, frame: Size): Box | null {
  const { width, height } = frame;
  if (shape.kind === 'rect') return inPixels(shape.rect, frame);
  if (shape.kind === 'paint') {
    const boxes = shape.strokes.flatMap((stroke) => {
      if (stroke.autoMask !== undefined) return [null];
      if (stroke.erase) return [];
      const size = (stroke.size * Math.min(width, height)) / 100;
      const reach = (size / 2) * (1 + (stroke.soft ?? 0) / 100) + 2;
      const xs = stroke.points.filter((_, i) => !(i % 2));
      const ys = stroke.points.filter((_, i) => i % 2);
      return [
        {
          x: Math.min(...xs) * width - reach,
          y: Math.min(...ys) * height - reach,
          right: Math.max(...xs) * width + reach,
          bottom: Math.max(...ys) * height + reach,
        },
      ];
    });
    return around(boxes);
  }
  return shape.kind === 'area' ? partsBox(shape.area, frame) : null;
}

const inPixels = (rect: Rect, { width, height }: Size): Box => ({
  x: rect.x * width,
  y: rect.y * height,
  right: (rect.x + rect.width) * width,
  bottom: (rect.y + rect.height) * height,
});

const EMPTY: Box = { x: 0, y: 0, right: 0, bottom: 0 };

const around = (boxes: readonly (Box | null)[]): Box | null => {
  if (boxes.some((box) => !box)) return null;
  const all = boxes as readonly Box[];
  if (!all.length) return EMPTY;
  return {
    x: Math.min(...all.map((box) => box.x)),
    y: Math.min(...all.map((box) => box.y)),
    right: Math.max(...all.map((box) => box.right)),
    bottom: Math.max(...all.map((box) => box.bottom)),
  };
};

/** The box round what a list of parts adds; null when one isn't told here. What cuts it is told too, not counted. */
function partsBox(area: AreaDraw, frame: Size): Box | null {
  if (!isPlain(area)) return null;
  const boxes = area.parts.map(({ op, shape }) => ({
    op,
    box: boxOf(shape, frame),
  }));
  return boxes.some(({ box }) => !box)
    ? null
    : around(boxes.flatMap(({ op, box }) => (op === 'add' ? [box] : [])));
}

function draw(
  context: OffscreenCanvasRenderingContext2D,
  parts: AreaDraw['parts'],
  frame: Size,
  /** The part of the frame the canvas is, and how large it is drawn. */
  at: { x: number; y: number; scale: number },
) {
  const { canvas } = context;
  for (const { op, shape } of parts) {
    const over = shape.kind === 'paint' && shape.over;
    const on = over
      ? context
      : new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
    if (!on) return;
    on.setTransform(1, 0, 0, 1, -at.x * at.scale, -at.y * at.scale);
    const { width, height } = frame;
    if (shape.kind === 'paint') {
      paintStrokes(on, shape.strokes, width * at.scale, height * at.scale, {
        boxed: true,
      });
    } else if (shape.kind === 'rect') {
      const box = inPixels(shape.rect, frame);
      on.fillRect(
        box.x * at.scale,
        box.y * at.scale,
        (box.right - box.x) * at.scale,
        (box.bottom - box.y) * at.scale,
      );
    } else if (shape.kind === 'area') {
      on.setTransform(1, 0, 0, 1, 0, 0);
      draw(on, shape.area.parts, frame, at);
    }
    on.setTransform(1, 0, 0, 1, 0, 0);
    if (over) continue;
    context.globalCompositeOperation = OPS[op] ?? 'source-over';
    context.drawImage(on.canvas, 0, 0);
    context.globalCompositeOperation = 'source-over';
  }
}

/** The share of a picture `frame` big an area covers, 0–1 of its pixels; null when only drawing it on the photo tells. */
export function plainShare(area: AreaJob, frame: Size): number | null {
  const box = partsBox(area, frame);
  if (!box) return null;
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.min(frame.width, Math.ceil(box.right)) - x;
  const height = Math.min(frame.height, Math.ceil(box.bottom)) - y;
  if (width <= 0 || height <= 0) return 0;
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.ceil(width * scale)),
    Math.max(1, Math.ceil(height * scale)),
  );
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  draw(context, area.parts, frame, { x, y, scale });
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > FILLED) count++;
  return Math.min(1, count / (scale * scale) / (frame.width * frame.height));
}
