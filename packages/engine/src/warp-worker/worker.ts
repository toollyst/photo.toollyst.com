import { finish } from '../selection/edging/plane';
import { Apart, edgeAt, FAINT } from '../warp/apart';
import { type LivePicture, type LiveView, LiveWarp } from '../warp/live';
import type { ReadBox } from '../warp/read';
import type {
  WarpDrawn,
  WarpPictures,
  WarpWorkerMessage,
  WarpWorkerRequest,
} from './protocol';

/*
 * The warp worker: the photo as a hand bends it (`warp/live.ts`), worked out
 * off the window and off the render worker, so it follows the hand while
 * either is at something else.
 */

const scope = self as unknown as {
  postMessage(message: WarpWorkerMessage, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WarpWorkerRequest>) => void) | null;
};

/** What a picture as it moves may take, in ms: under a frame of the screen. */
const BUDGET = 9;
const COARSEST = 6;
/** Reading between sixteen pixels takes about so many times as long as the nearest one. */
const READS = 4;

/** Pixels of the screen to one of the picture's past which the stage shows them as squares. */
const SQUARES = 3;
/** What is made smaller takes from so many of the screen's pixels round it. */
const ROUND = 2;

const live = new LiveWarp();
/** Which pictures it has. */
let seen = 0;
/** The picture as it is bent, in its own pixels, and where it goes on the screen. */
const sheet = new OffscreenCanvas(1, 1).getContext('2d');
let view: LiveView | null = null;
const desk = new OffscreenCanvas(1, 1).getContext('2d');
/** What is worked out coarsely, before it goes on the desk. */
const few = new OffscreenCanvas(1, 1).getContext('2d');
/** How long one pixel took of late, the nearest read, in ms. */
let cost = 25e-6;
/** Drawn as the hand went on, coarser than it is: finer once it rests. */
let rough: ReadBox | null = null;
/** What the window has of what is held, as it was told. */
let toldHeld: string | null = null;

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

/** How solid a picture is at each pixel. */
function solidOf(bitmap: ImageBitmap): Uint8Array {
  const bytes = bytesOf(bitmap);
  const out = new Uint8Array(bytes.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = bytes[i * 4 + 3];
  return out;
}

/** Someone on it told apart: they alone are bent, over what is behind them. */
function alone(picture: LivePicture, mask: Uint8Array): LivePicture {
  const { view, size, base } = picture;
  const { width, height, scaleX } = view;
  for (let i = 0; i < mask.length; i++) if (mask[i] < FAINT) mask[i] = 0;
  const short = Math.min(size.width, size.height) * scaleX;
  const apart = finish(
    Apart.of({ pixels: base, mask, width, height, ...edgeAt(short, scaleX) }),
  );
  if (!apart) return picture;
  const { pixels, ask } = apart.plate();
  const all = { left: 0, top: 0, right: width, bottom: height };
  const { unsure } = apart;
  return {
    ...picture,
    base: finish(apart.alone(all)),
    under: pixels,
    ask,
    together: unsure && { unsure, picture: apart.picture },
  };
}

function take({ size, solid, under, person, within, ...rest }: WarpPictures) {
  const base = bytesOf(rest.base);
  if (solid) {
    const alone = solidOf(solid);
    for (let i = 0; i < alone.length; i++) {
      base[i * 4 + 3] = (base[i * 4 + 3] * alone[i]) / 255;
    }
  }
  ({ view } = rest);
  if (sheet) {
    sheet.canvas.width = rest.sheet.width;
    sheet.canvas.height = rest.sheet.height;
  }
  const picture = {
    view: rest.sheet,
    size,
    base,
    under: under ? bytesOf(under) : null,
    within: within ? solidOf(within) : null,
  };
  live.setPicture(person ? alone(picture, solidOf(person)) : picture);
}

/** A place within a hair of a whole pixel is that: read from between two, sharp pixels come out soft. */
const evenly = (pixels: number) => {
  const near = Math.round(pixels);
  return Math.abs(pixels - near) < 1e-3 ? near : pixels;
};

/**
 * What of the screen a box of the sheet is on, as the stage itself would
 * show it: out of the sheet, or while it moves out of `coarse`, that box of
 * it with fewer pixels.
 */
function shown(
  box: ReadBox,
  coarse?: { canvas: OffscreenCanvas; every: number },
): WarpDrawn | null {
  const { view: on } = live;
  if (!on || !view || !sheet || !desk) return null;
  const kx = view.scaleX / on.scaleX;
  const ky = view.scaleY / on.scaleY;
  const x = view.left - on.left * kx;
  const y = view.top - on.top * ky;
  const round = coarse ? 0 : ROUND;
  const part = {
    left: Math.max(0, Math.floor(x + box.left * kx) - round),
    top: Math.max(0, Math.floor(y + box.top * ky) - round),
    right: Math.min(view.width, Math.ceil(x + box.right * kx) + round),
    bottom: Math.min(view.height, Math.ceil(y + box.bottom * ky) + round),
  };
  if (part.right <= part.left || part.bottom <= part.top) return null;
  desk.canvas.width = part.right - part.left;
  desk.canvas.height = part.bottom - part.top;
  desk.imageSmoothingEnabled = coarse !== undefined || kx < SQUARES;
  desk.imageSmoothingQuality = coarse ? 'low' : 'high';
  if (coarse) {
    const { canvas, every } = coarse;
    desk.drawImage(
      canvas,
      x + box.left * kx - part.left,
      y + box.top * ky - part.top,
      canvas.width * every * kx,
      canvas.height * every * ky,
    );
  } else {
    desk.drawImage(
      sheet.canvas,
      evenly(x) - part.left,
      evenly(y) - part.top,
      evenly(on.width * kx),
      evenly(on.height * ky),
    );
  }
  const picture = desk.canvas.transferToImageBitmap();
  return { seen, box: part, every: coarse?.every ?? 1, picture };
}

function draw(box: ReadBox, moving: boolean): WarpDrawn | null {
  const count = (box.right - box.left) * (box.bottom - box.top);
  let every = 1;
  if (moving && count * cost * READS > BUDGET) {
    every = Math.min(
      COARSEST,
      Math.max(2, Math.ceil(Math.sqrt((count * cost) / BUDGET))),
    );
  }
  const from = performance.now();
  const made = live.pixels(box, every);
  if (!made || !sheet || !few) return null;
  const read = count / every ** 2;
  const each = (performance.now() - from) / read / (every === 1 ? READS : 1);
  if (read > 5000) cost = cost * 0.7 + each * 0.3;
  const pixels = new ImageData(made.data, made.width, made.height);
  if (every === 1) {
    if (!moving) rough = null;
    sheet.putImageData(pixels, box.left, box.top);
    return shown(box);
  }
  rough = live.joined(box, rough);
  few.canvas.width = made.width;
  few.canvas.height = made.height;
  few.putImageData(pixels, 0, 0);
  return shown(box, { canvas: few.canvas, every });
}

/** What is held where it is, seen through its color; undefined when the window has it as it is. */
function heldNow(tint: string | null): ImageBitmap | null | undefined {
  const { held, heldBy } = live;
  const told = held && tint ? `${heldBy} ${tint}` : null;
  if (told === toldHeld) return undefined;
  toldHeld = told;
  if (!held || !tint) return null;
  const { width, height, held: cells } = held;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < cells.length; i++) data[i * 4 + 3] = cells[i] * 255;
  if (!desk) return null;
  desk.canvas.width = width;
  desk.canvas.height = height;
  desk.putImageData(new ImageData(data, width, height), 0, 0);
  desk.globalCompositeOperation = 'source-in';
  desk.fillStyle = tint;
  desk.fillRect(0, 0, width, height);
  return desk.canvas.transferToImageBitmap();
}

scope.onmessage = ({ data }) => {
  if (data.type === 'picture') {
    rough = null;
    ({ seen } = data);
    take(data.pictures);
    return;
  }
  const from = performance.now();
  const { id, bend, moving, all, tint } = data;
  const came = live.bend(bend, { moving, all });
  // At rest, all that was drawn coarsely is drawn again.
  const box = moving ? came : live.joined(came, rough);
  const drawn = box && draw(box, moving);
  const held = heldNow(tint);
  scope.postMessage(
    { type: 'drawn', id, drawn, held, took: performance.now() - from },
    [drawn?.picture, held].filter((each) => !!each),
  );
};
