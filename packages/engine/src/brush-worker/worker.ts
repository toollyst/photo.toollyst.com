import { LiveStroke } from '../brush/live';
import type { Painted } from '../brush/paint';
import type { BrushWorkerMessage, BrushWorkerRequest } from './protocol';

/*
 * The brush worker: strokes painted as a hand draws them (`brush/live.ts`),
 * off the window and off the render worker, so they follow the hand while
 * either is at something else.
 */

const scope = self as unknown as {
  postMessage(message: BrushWorkerMessage, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<BrushWorkerRequest>) => void) | null;
};

const strokes = new Map<number, LiveStroke>();
const desk = new OffscreenCanvas(1, 1).getContext('2d');

/** Paint (premultiplied, 0–1) as a picture. */
function pictureOf({ width, height, data }: Painted): ImageBitmap | null {
  if (!desk) return null;
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a <= 0) continue;
    const straight = 255 / a;
    bytes[i] = data[i] * straight;
    bytes[i + 1] = data[i + 1] * straight;
    bytes[i + 2] = data[i + 2] * straight;
    bytes[i + 3] = a * 255;
  }
  desk.canvas.width = width;
  desk.canvas.height = height;
  desk.putImageData(new ImageData(bytes, width, height), 0, 0);
  return desk.canvas.transferToImageBitmap();
}

scope.onmessage = ({ data }) => {
  const { id } = data;
  if (data.type === 'begin') {
    const { size, within, seed } = data;
    strokes.set(id, new LiveStroke(size.width, size.height, seed, within));
    return;
  }
  if (data.type === 'end') {
    strokes.delete(id);
    return;
  }
  const from = performance.now();
  const painted = strokes.get(id)?.next(data.stroke);
  const picture = painted && pictureOf(painted);
  const drawn = picture && {
    box: {
      x: painted.x,
      y: painted.y,
      width: painted.width,
      height: painted.height,
    },
    picture,
  };
  scope.postMessage(
    { id, drawn: drawn ?? null, took: performance.now() - from },
    drawn ? [drawn.picture] : [],
  );
};
