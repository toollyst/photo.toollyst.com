import { LiveWarp } from '../warp/live';
import type { ReadBox } from '../warp/read';
import type {
  WarpPictures,
  WarpWorkerMessage,
  WarpWorkerRequest,
} from './protocol';

/*
 * The warp worker: the photo as a hand bends it (`warp/live.ts`), drawn on
 * the stage's own canvases off the window and off the render worker, so it
 * follows the hand while either is at something else.
 */

const scope = self as unknown as {
  postMessage(message: WarpWorkerMessage): void;
  onmessage: ((event: MessageEvent<WarpWorkerRequest>) => void) | null;
};

/** What a picture as it moves may take, in ms: under a frame of the screen. */
const BUDGET = 9;
const COARSEST = 6;

const live = new LiveWarp();
let picture: OffscreenCanvasRenderingContext2D | null = null;
let held: OffscreenCanvasRenderingContext2D | null = null;
const small = new OffscreenCanvas(1, 1).getContext('2d');
const veil = new OffscreenCanvas(1, 1).getContext('2d');
/** How long one pixel took of late, in ms. */
let cost = 25e-6;

/** A picture's bytes, taken from it. */
function bytesOf(bitmap: ImageBitmap): Uint8ClampedArray {
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, width, height).data;
}

function take(pictures: WarpPictures | null) {
  clear();
  if (!pictures) {
    live.setPicture(null);
    return;
  }
  const { view, size, solid, under } = pictures;
  const base = bytesOf(pictures.base);
  if (solid) {
    const alone = bytesOf(solid);
    for (let i = 3; i < base.length; i += 4) {
      base[i] = (base[i] * alone[i]) / 255;
    }
  }
  live.setPicture({ view, size, base, under: under ? bytesOf(under) : null });
  for (const context of [picture, held]) {
    if (!context) continue;
    context.canvas.width = view.width;
    context.canvas.height = view.height;
  }
}

function clear() {
  for (const context of [picture, held]) {
    context?.clearRect(0, 0, context.canvas.width, context.canvas.height);
  }
}

function draw(box: ReadBox, every: number, over: readonly ReadBox[]) {
  const made = live.pixels(box, every);
  if (!made || !picture) return;
  const pixels = new ImageData(made.data, made.width, made.height);
  if (every === 1) picture.putImageData(pixels, box.left, box.top);
  else if (small) {
    small.canvas.width = made.width;
    small.canvas.height = made.height;
    small.putImageData(pixels, 0, 0);
    picture.save();
    picture.beginPath();
    picture.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
    picture.clip();
    picture.clearRect(
      box.left,
      box.top,
      box.right - box.left,
      box.bottom - box.top,
    );
    picture.drawImage(
      small.canvas,
      box.left,
      box.top,
      made.width * every,
      made.height * every,
    );
    picture.restore();
  }
  for (const { left, top, right, bottom } of over) {
    picture.clearRect(left, top, right - left, bottom - top);
  }
}

/** What is held where it is, seen through its color. */
function drawHeld(tint: string | null) {
  if (!held || !veil) return;
  const { width, height } = held.canvas;
  held.clearRect(0, 0, width, height);
  const cells = tint ? live.held : null;
  const { view } = live;
  if (!cells || !view || !tint) return;
  veil.canvas.width = cells.width;
  veil.canvas.height = cells.height;
  const image = veil.createImageData(cells.width, cells.height);
  for (let i = 0; i < cells.held.length; i++) {
    image.data[i * 4 + 3] = cells.held[i] * 255;
  }
  veil.putImageData(image, 0, 0);
  veil.globalCompositeOperation = 'source-in';
  veil.fillStyle = tint;
  veil.fillRect(0, 0, cells.width, cells.height);
  veil.globalCompositeOperation = 'source-over';
  const size = live.size;
  if (!size) return;
  held.drawImage(
    veil.canvas,
    view.left,
    view.top,
    size.width * view.scaleX,
    size.height * view.scaleY,
  );
}

/** Drawn as the hand went on, coarser than it is: finer once it rests. */
let rough: ReadBox | null = null;

scope.onmessage = ({ data }) => {
  if (data.type === 'canvases') {
    picture = data.picture.getContext('2d');
    held = data.held.getContext('2d');
    return;
  }
  if (data.type === 'picture') {
    rough = null;
    take(data.pictures);
    return;
  }
  if (data.type === 'clear') {
    rough = null;
    clear();
    live.forget();
    return;
  }
  const from = performance.now();
  const { id, bend, moving, all, over, tint } = data;
  const came = live.bend(bend, { moving, all });
  // At rest, all that was drawn coarsely is drawn again.
  const box = moving ? came : live.joined(came, rough);
  let every = 1;
  if (box) {
    const count = (box.right - box.left) * (box.bottom - box.top);
    if (moving) {
      const most = BUDGET / cost;
      every = Math.min(
        COARSEST,
        Math.max(2, Math.ceil(Math.sqrt(count / most))),
      );
      if (count * cost * 4 < BUDGET) every = 1;
    }
    const start = performance.now();
    draw(box, every, over);
    const done = count / every ** 2;
    // Between sixteen pixels takes about four times as long.
    const each = (performance.now() - start) / done / (every === 1 ? 4 : 1);
    if (done > 5000) cost = cost * 0.7 + each * 0.3;
    rough = every > 1 ? live.joined(box, rough) : moving ? rough : null;
  }
  drawHeld(tint);
  scope.postMessage({
    type: 'drawn',
    id,
    took: performance.now() - from,
    every,
  });
};
