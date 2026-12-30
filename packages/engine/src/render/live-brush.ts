import type { Box } from '../brush/paint';
import type {
  BrushWorkerMessage,
  BrushWorkerRequest,
} from '../brush-worker/protocol';
import type { Rect, Size, Stroke } from '../core/types';

/*
 * Main thread. Strokes painted while a hand draws them, by a worker of their
 * own (`brush-worker/`), started with the first. Each stroke is a picture
 * that grows: while one step of it is worked out only the last of what came
 * since waits, so it never falls behind the hand.
 */

/**
 * A dab is worked out no wider than so many pixels; a wider one as so many,
 * made larger. How many this machine paints in time is told by the strokes
 * before, from this for the first.
 */
const WIDEST = { least: 240, first: 480, most: 1200 };
/** What a step of a stroke may take of a frame, in ms: the rest is the window's. */
const STEP_MS = 6;

/** Where a stroke is seen: how large the whole photo is on the screen, where its corner is there, and what of the screen there is, all in its pixels. */
export type BrushView = {
  photo: Size;
  left: number;
  top: number;
  width: number;
  height: number;
  /** The photo's own size: no more than its pixels are painted. */
  own: Size;
};

/** The box round two, either of which may be none. */
const around = (a: Rect | null, b: Rect): Rect => {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

export class PaintedStroke {
  /** Its paint so far, on `box` of the photo (0–1). */
  canvas: OffscreenCanvas;
  box: Rect;
  private readonly context: OffscreenCanvasRenderingContext2D | null;
  private readonly size: Size;
  private readonly within: Box;
  /** How wide its brush is, of the photo's width. */
  private readonly widest: number;
  private changed: Rect | null = null;
  /** The box it is on, in pixels of what is painted. */
  private painted: Rect | null = null;
  private busy = false;
  private waits: Stroke | null = null;
  private stopped = false;
  private settled: (() => void)[] = [];
  private readonly took: number[] = [];

  constructor(
    view: BrushView,
    /** How wide its brush is at the most, in pixels of the screen. */
    widest: number,
    /** How wide one is worked out at the most. */
    private readonly most: number,
    private readonly ask: (
      request:
        | { type: 'begin'; size: Size; within: Box }
        | { type: 'go'; stroke: Stroke }
        | { type: 'end' },
    ) => void,
    /** More of it is there. */
    private readonly grew: () => void,
  ) {
    const { photo, own } = view;
    this.widest = widest / photo.width;
    const share = Math.min(1, own.width / photo.width, most / widest);
    this.size = {
      width: Math.max(1, Math.round(photo.width * share)),
      height: Math.max(1, Math.round(photo.height * share)),
    };
    // On the screen's pixels where it has as many.
    const [left, top] = [Math.round(view.left), Math.round(view.top)];
    const kx = this.size.width / photo.width;
    const ky = this.size.height / photo.height;
    const x = Math.max(0, Math.floor(-left * kx));
    const y = Math.max(0, Math.floor(-top * ky));
    this.within = {
      x,
      y,
      width: Math.max(
        1,
        Math.min(this.size.width, Math.ceil((view.width - left) * kx)) - x,
      ),
      height: Math.max(
        1,
        Math.min(this.size.height, Math.ceil((view.height - top) * ky)) - y,
      ),
    };
    const { width, height } = this.within;
    this.canvas = new OffscreenCanvas(width, height);
    this.context = this.canvas.getContext('2d');
    this.box = {
      x: x / this.size.width + (left - view.left) / photo.width,
      y: y / this.size.height + (top - view.top) / photo.height,
      width: width / this.size.width,
      height: height / this.size.height,
    };
    ask({ type: 'begin', size: this.size, within: this.within });
  }

  /** The stroke with more points to it. */
  go(stroke: Stroke) {
    if (this.stopped) return;
    if (this.busy) {
      this.waits = stroke;
      return;
    }
    this.busy = true;
    this.ask({ type: 'go', stroke });
  }

  /** What the worker painted. */
  take({ drawn, took }: BrushWorkerMessage) {
    this.busy = false;
    this.took.push(took);
    const { waits } = this;
    this.waits = null;
    if (waits) this.go(waits);
    if (drawn) {
      const { box, picture } = drawn;
      const [x, y] = [box.x - this.within.x, box.y - this.within.y];
      this.context?.clearRect(x, y, box.width, box.height);
      this.context?.drawImage(picture, x, y);
      picture.close();
      const at = { ...box, x, y };
      this.painted = around(this.painted, at);
      this.changed = around(this.changed, at);
    }
    if (drawn) this.grew();
    if (!this.busy) for (const each of this.settled.splice(0)) each();
  }

  /** How wide a dab may be for the next stroke's steps to be done in time, by this one's; as it was after one too short to tell. */
  pace(): number {
    const { took, most, size, widest } = this;
    const dab = Math.min(most, widest * size.width);
    if (took.length < 8 || dab < WIDEST.least) return most;
    const usual = [...took].sort((a, b) => a - b)[took.length >> 1];
    // Fast enough at less than the most says nothing of that.
    if (usual <= STEP_MS && dab < 0.9 * most) return most;
    const could = dab * Math.sqrt(STEP_MS / Math.max(0.1, usual));
    return Math.min(WIDEST.most, Math.max(WIDEST.least, could));
  }

  /** The worker stopped: what is painted is all there will be. */
  stop() {
    this.stopped = true;
    this.waits = null;
    this.busy = false;
    for (const each of this.settled.splice(0)) each();
  }

  /** What of it (0–1 of its box) is other than when this was last asked. */
  takeChanged(): Rect | null {
    const { changed } = this;
    this.changed = null;
    if (!changed) return null;
    const { width, height } = this.canvas;
    // Made larger, its pixels fade into the ones beside them.
    return {
      x: (changed.x - 1) / width,
      y: (changed.y - 1) / height,
      width: (changed.width + 2) / width,
      height: (changed.height + 2) / height,
    };
  }

  /** Once all it was told of is painted. */
  whole(): Promise<void> {
    if (!this.busy) return Promise.resolve();
    return new Promise((resolve) => this.settled.push(resolve));
  }

  /** Nothing is added any more: only the part of the canvas it is on is kept. Null when it painted nothing that is seen. */
  end(): { canvas: OffscreenCanvas; box: Rect } | null {
    this.ask({ type: 'end' });
    const { painted, canvas, box } = this;
    if (!painted) return null;
    const { x, y, width, height } = painted;
    const cut = new OffscreenCanvas(width, height);
    cut.getContext('2d')?.drawImage(canvas, -x, -y);
    return {
      canvas: cut,
      box: {
        x: box.x + (x / canvas.width) * box.width,
        y: box.y + (y / canvas.height) * box.height,
        width: (width / canvas.width) * box.width,
        height: (height / canvas.height) * box.height,
      },
    };
  }
}

export class LiveBrush {
  private worker: Worker | null = null;
  private nextId = 1;
  private most = WIDEST.first;
  private readonly strokes = new Map<number, PaintedStroke>();

  /** `start` starts the brush worker (its own `new Worker(new URL(…))`). */
  constructor(private readonly start: () => Worker) {}

  private started(): Worker {
    if (this.worker) return this.worker;
    const worker = this.start();
    worker.onmessage = ({ data }: MessageEvent<BrushWorkerMessage>) => {
      const stroke = this.strokes.get(data.id);
      if (stroke) stroke.take(data);
      else data.drawn?.picture.close();
    };
    worker.onerror = (event) => {
      // The photo is still drawn once the hand lets go; the next stroke starts another.
      console.warn(event.message);
      this.worker = null;
      worker.terminate();
      for (const stroke of this.strokes.values()) stroke.stop();
    };
    this.worker = worker;
    return worker;
  }

  /** Has the worker there before the first stroke. */
  ready() {
    this.started();
  }

  /**
   * A stroke that begins, seen in `view`. `seed`: which of its layer's it
   * will be, from 1. `grew` says there is more of it to be seen.
   */
  begin(
    view: BrushView,
    { widest, seed, grew }: { widest: number; seed: number; grew: () => void },
  ): PaintedStroke {
    const id = this.nextId++;
    const worker = this.started();
    const stroke: PaintedStroke = new PaintedStroke(
      view,
      widest,
      this.most,
      (request) => {
        const told: BrushWorkerRequest =
          request.type === 'begin'
            ? { ...request, id, seed }
            : { ...request, id };
        worker.postMessage(told);
        if (request.type !== 'end') return;
        this.most = stroke.pace();
        this.strokes.delete(id);
      },
      grew,
    );
    this.strokes.set(id, stroke);
    return stroke;
  }
}
