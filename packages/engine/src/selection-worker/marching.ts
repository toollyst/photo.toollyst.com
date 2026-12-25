import {
  type EdgeView,
  edgeOf,
  type MaskLevels,
  mappedMask,
  onScreen,
} from '../selection/edge';

/*
 * Selection worker only. The line round a selection on the stage: black
 * and white dashes along it, moving. The line is found once for a view;
 * from then on each frame only lays the dashes on it, so a selection of a
 * hundred thousand pieces marches like a rectangle.
 */

/** A dash, in CSS pixels along a level or upright line. */
const DASH = 6;
/** It moves a CSS pixel this often. */
const EVERY_MS = 50;

type Line = {
  context: OffscreenCanvasRenderingContext2D;
  /** The line, opaque where it is. */
  edge: OffscreenCanvas;
  dashes: CanvasPattern;
  ratio: number;
};

const contextOf = (canvas: OffscreenCanvas) => {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  return context;
};

/** Dashes that run down to the left: along a level and an upright line both, `dash` long. */
function dashesOf(ratio: number): OffscreenCanvas {
  const dash = Math.max(2, Math.round(DASH * ratio));
  const side = dash * 2;
  const tile = new OffscreenCanvas(side, side);
  const context = contextOf(tile);
  const pixels = context.createImageData(side, side);
  for (let y = 0, i = 0; y < side; y++) {
    for (let x = 0; x < side; x++, i += 4) {
      const light = (x + y) % side < dash ? 255 : 0;
      pixels.data.set([light, light, light, 255], i);
    }
  }
  context.putImageData(pixels, 0, 0);
  return tile;
}

/** One stage's line, on its two canvases in turn. */
export class Marching {
  private readonly contexts: OffscreenCanvasRenderingContext2D[];
  private line: Line | null = null;
  private marches = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** How far the dashes have come, in CSS pixels: by the clock, whatever else takes its time. */
  private at = 0;
  private closed = false;

  constructor(canvases: OffscreenCanvas[]) {
    this.contexts = canvases.map(contextOf);
  }

  /** Draws the line round `mask` for a view on canvas `on`; `shown` when it is on the screen's way. */
  show(
    on: number,
    mask: MaskLevels,
    view: EdgeView,
    ratio: number,
    shown: () => void,
  ) {
    const { width, height } = view;
    const context = this.contexts[on];
    const edge = new OffscreenCanvas(width, height);
    const pixels = new Uint32Array(width * height);
    const line = view.map
      ? edgeOf(mappedMask(mask, view), onScreen(view))
      : edgeOf(mask, view);
    for (let i = 0; i < line.length; i++) if (line[i]) pixels[i] = 0xff000000;
    contextOf(edge).putImageData(
      new ImageData(new Uint8ClampedArray(pixels.buffer), width, height),
      0,
      0,
    );
    context.canvas.width = width;
    context.canvas.height = height;
    const dashes = context.createPattern(dashesOf(ratio), 'repeat');
    if (!dashes) throw new Error('Canvas is not available.');
    this.line = { context, edge, dashes, ratio };
    this.draw();
    // A canvas's picture goes to the page as this task ends, at the soonest.
    afterFrame(shown);
    this.schedule();
  }

  march(on: boolean) {
    this.marches = on;
    this.schedule();
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.line = null;
  }

  private schedule() {
    clearTimeout(this.timer);
    if (!this.marches || !this.line || this.closed) return;
    const now = performance.now();
    this.timer = setTimeout(
      () => {
        this.at = Math.round(performance.now() / EVERY_MS);
        this.draw();
        this.schedule();
      },
      EVERY_MS - (now % EVERY_MS),
    );
  }

  private draw() {
    if (!this.line) return;
    const { context, edge, dashes, ratio } = this.line;
    const { width, height } = context.canvas;
    dashes.setTransform(
      new DOMMatrix([1, 0, 0, 1, -Math.round(this.at * ratio), 0]),
    );
    context.globalCompositeOperation = 'copy';
    context.fillStyle = dashes;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(edge, 0, 0);
  }
}

/** Runs `then` once a frame drawn now is with the page. */
export function afterFrame(then: () => void) {
  if (typeof requestAnimationFrame !== 'function') {
    setTimeout(then, 32);
    return;
  }
  // A page out of sight has no frames: it is told all the same.
  let told = false;
  const tell = () => {
    if (told) return;
    told = true;
    then();
  };
  requestAnimationFrame(() => requestAnimationFrame(tell));
  setTimeout(tell, 100);
}
