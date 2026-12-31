import { LikeLive } from '../brush/like';
import { type Live, LiveMix, type LivePiece, LiveStroke } from '../brush/live';
import type { Pickup } from '../brush/mixer';
import type { Box } from '../brush/paint';
import { giveTip } from '../core/brush/brush-tip';
import { symmetricStrokes } from '../core/path/symmetry';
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

type Begun = Extract<BrushWorkerRequest, { type: 'begin' }>;
type Context = OffscreenCanvasRenderingContext2D;

function contextOf(width: number, height: number, read = false): Context {
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: read,
  });
  if (!context) throw new Error('Canvas is not available.');
  return context;
}

const desk = contextOf(1, 1);

/** Pixels each way of the squares a copy of a stroke is kept in. */
const TILE = 256;

/** The picture of one copy of a stroke, as large as that is: the copies lie over one another, in turn. */
class Kept {
  private readonly tiles = new Map<string, { at: Box; context: Context }>();

  private *on(box: Box, make = false) {
    const [x0, y0] = [Math.floor(box.x / TILE), Math.floor(box.y / TILE)];
    const x1 = Math.floor((box.x + box.width - 1) / TILE);
    const y1 = Math.floor((box.y + box.height - 1) / TILE);
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const key = `${i} ${j}`;
        let tile = this.tiles.get(key);
        if (!tile && make) {
          const at = { x: i * TILE, y: j * TILE, width: TILE, height: TILE };
          tile = { at, context: contextOf(TILE, TILE) };
          this.tiles.set(key, tile);
        }
        if (tile) yield tile;
      }
    }
  }

  put(piece: Box, image: ImageData) {
    for (const { at, context } of this.on(piece, true)) {
      context.putImageData(image, piece.x - at.x, piece.y - at.y);
    }
  }

  /** Draws what is of it in a box on a canvas whose corner is the box's. */
  drawOn(context: Context, box: Box) {
    for (const { at, context: from } of this.on(box)) {
      context.drawImage(from.canvas, at.x - box.x, at.y - box.y);
    }
  }
}

type Going = {
  begun: Begun;
  /** What a mixer brush picks up from, or one that reaches only like colors looks at. */
  under: Uint8ClampedArray | null;
  copies: { live: Live; kept: Kept }[];
};

const going = new Map<number, Going>();
/** What the last mixer brush had on it, for one that isn't cleaned. */
let carried: Pickup | null = null;

/** A piece as straight bytes. */
function imageOf({ width, height, data }: LivePiece): ImageData {
  if (data instanceof Uint8ClampedArray) {
    return new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height);
  }
  const image = new ImageData(width, height);
  const bytes = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a <= 0) continue;
    const straight = 255 / a;
    bytes[i] = data[i] * straight;
    bytes[i + 1] = data[i + 1] * straight;
    bytes[i + 2] = data[i + 2] * straight;
    bytes[i + 3] = a * 255;
  }
  return image;
}

function begin(begun: Begun) {
  const { mixer, like, within } = begun;
  const shown = mixer?.under ?? like?.under;
  let under: Uint8ClampedArray | null = null;
  if (shown) {
    const context = contextOf(within.width, within.height, true);
    context.drawImage(shown, 0, 0, within.width, within.height);
    shown.close();
    under = context.getImageData(0, 0, within.width, within.height).data;
  }
  going.set(begun.id, { begun, under, copies: [] });
}

/** One more copy of a stroke, painted by itself. */
function copyOf({ begun, under }: Going): Live {
  const { size, seed, within, mixer, like } = begun;
  const { width, height } = size;
  if (mixer) {
    const dirty = mixer.dirty ? carried : null;
    return new LiveMix(width, height, seed, within, under, dirty);
  }
  const live = new LiveStroke(width, height, seed, within);
  return like && under
    ? new LikeLive(live, width, height, within, under)
    : live;
}

scope.onmessage = ({ data }) => {
  if (data.type === 'tip') {
    giveTip(data.assetId, data.tip);
    return;
  }
  if (data.type === 'begin') {
    begin(data);
    return;
  }
  const { id } = data;
  const now = going.get(id);
  if (data.type === 'end') {
    const live = now?.copies.at(-1)?.live;
    if (live instanceof LiveMix) carried = live.carries;
    going.delete(id);
    return;
  }
  const from = performance.now();
  const drawn: NonNullable<BrushWorkerMessage['drawn']> = [];
  if (now) {
    const { size, symmetry } = now.begun;
    const [strokes] = symmetry
      ? symmetricStrokes([data.stroke], symmetry, size.width, size.height)
      : [[data.stroke]];
    const boxes: Box[] = [];
    strokes.forEach((stroke, i) => {
      now.copies[i] ??= { live: copyOf(now), kept: new Kept() };
      const { live, kept } = now.copies[i];
      const piece = live.next(stroke);
      if (!piece) return;
      const { x, y, width, height } = piece;
      const box = { x, y, width, height };
      const image = imageOf(piece);
      if (strokes.length > 1) {
        kept.put(box, image);
        boxes.push(box);
        return;
      }
      desk.canvas.width = width;
      desk.canvas.height = height;
      desk.putImageData(image, 0, 0);
      drawn.push({ box, picture: desk.canvas.transferToImageBitmap() });
    });
    for (const box of boxes) {
      desk.canvas.width = box.width;
      desk.canvas.height = box.height;
      for (const { kept } of now.copies) kept.drawOn(desk, box);
      drawn.push({ box, picture: desk.canvas.transferToImageBitmap() });
    }
  }
  scope.postMessage(
    { id, drawn, took: performance.now() - from },
    drawn.map(({ picture }) => picture),
  );
};
