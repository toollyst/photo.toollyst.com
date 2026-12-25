import type { Rect, Size } from '../core/types';
import {
  answerBytes,
  type PaintedAnswer,
  type PaintJob,
} from '../selection/answers';
import type { EdgeView, MaskLevels } from '../selection/edge';
import type {
  SelectionWorkerMessage,
  SelectionWorkerRequest,
} from '../selection-worker/protocol';
import type { WireAsk } from '../selection-worker/wires';
import type { AreaDraw, MaskBytes } from './protocol';
import { WorkerPool } from './worker-pool';

/*
 * Main thread. The line round a selection, and what is asked of its mask,
 * off the window and off the render worker: two selection workers
 * (`selection-worker/`), started on first use. One draws the line on the
 * stage's own canvases and keeps the masks; the other works out masks (and
 * the way along an edge) and paints what a press would select, so the line
 * goes on meanwhile. When one stops, what it kept is gone and its canvases
 * draw no more: `whenLost` and `whenPaintLost` say so, and the stage starts
 * over.
 */

/** A selection's mask, kept by the worker that draws the line round it, until let go. */
export type SelectionMask = Size & {
  id: number;
  /** The box round what is in by half or more, in pixels; null when nothing is. */
  bounds: Rect | null;
  /** Nothing is out. */
  full: boolean;
};

/** A part of a photo's picture kept to find ways along its edges in, until let go. */
export type EdgePart = Size & {
  id: number;
  /** Its strongest edge, as `WireAsk.most` counts. */
  most: number;
};

/** What a part keeps of a pixel: how its brightness changes, its strength and its cost. */
const PART_BYTES = 12;

/** Two canvases over the photo the line is drawn on, in turn. */
export type SelectionSurface = {
  /**
   * Draws the line round `mask` for a view on canvas `on` (0 or 1):
   * resolves once it is there, false when the mask was let go before.
   */
  show(
    on: number,
    mask: SelectionMask,
    view: EdgeView,
    ratio: number,
  ): Promise<boolean>;
  /** Whether it marches; else what is shown stands still, and nothing is drawn. */
  march(on: boolean): void;
  close(): void;
};

/** What a picture said of itself, kept to paint from until let go. */
export type KeptAnswer = { id: number };

/** Two canvases over the photo what a press would select is painted on, in turn. */
export type PaintSurface = {
  /** Paints on canvas `on` (0 or 1): resolves once it is there, false when the answer was let go before. */
  paint(on: number, answer: KeptAnswer, job: PaintJob): Promise<boolean>;
  close(): void;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

const STOPPED = 'The selection’s line stopped.';

export class Selections {
  private readonly pools: { line: WorkerPool; counting: WorkerPool };
  private readonly pending = {
    line: new Map<number, Pending>(),
    counting: new Map<number, Pending>(),
  };
  /** Lines and paint asked for and not shown yet, by turn. */
  private readonly showing = {
    line: new Map<number, (drawn: boolean) => void>(),
    counting: new Map<number, (drawn: boolean) => void>(),
  };
  /** Bytes the kept masks take, by mask. */
  private readonly kept = new Map<number, number>();
  /** The same of the parts of pictures and what pictures said, which the other worker keeps. */
  private readonly parts = new Map<number, number>();
  private readonly lost = {
    line: new Set<() => void>(),
    counting: new Set<() => void>(),
  };
  private nextId = 1;

  /** `start` starts a selection worker by name; `held` hears the bytes its masks take. */
  constructor(
    start: (name: string) => Worker,
    private readonly held: (bytes: number) => void,
  ) {
    const pool = (of: 'line' | 'counting', name: string) =>
      new WorkerPool({
        size: () => 1,
        start: () => start(name),
        receive: (data) => this.receive(of, data as SelectionWorkerMessage),
        lost: (error) => this.stopped(of, error),
        stopped: STOPPED,
      });
    this.pools = {
      line: pool('line', 'photo-selection-line'),
      counting: pool('counting', 'photo-selection'),
    };
  }

  /** An area no pixel tells of (`isAreaAlone`), as a mask over a picture of `size`. */
  outline(area: AreaDraw, { width, height }: Size): Promise<SelectionMask> {
    return this.keep(
      this.ask<MaskLevels>('counting', (id) => ({
        type: 'outline',
        id,
        area,
        width,
        height,
      })),
    );
  }

  /** A mask drawn by the render worker, kept for the line; its bytes are handed over. */
  mask({ width, height, data }: MaskBytes): Promise<SelectionMask> {
    return this.keep(
      this.ask<MaskLevels>(
        'counting',
        (id) => ({ type: 'levels', id, mask: data, width, height }),
        [data.buffer],
      ),
    );
  }

  private async keep(made: Promise<MaskLevels>): Promise<SelectionMask> {
    const levels = await made;
    const id = this.nextId++;
    const { width, height, bounds, full } = levels;
    const bytes = levels.levels.reduce((sum, each) => sum + each.byteLength, 0);
    this.post(
      'line',
      { type: 'keep', mask: id, levels },
      levels.levels.map(({ buffer }) => buffer as ArrayBuffer),
    );
    this.kept.set(id, bytes);
    this.tellHeld();
    return { id, width, height, bounds, full };
  }

  letGo({ id }: SelectionMask) {
    if (!this.kept.delete(id)) return;
    this.post('line', { type: 'let-go', mask: id });
    this.tellHeld();
  }

  /** Whether a pixel is in a kept mask, by half or more. */
  inside({ id: mask }: SelectionMask, x: number, y: number): Promise<boolean> {
    return this.ask<boolean>('line', (id) => ({
      type: 'inside',
      id,
      mask,
      x,
      y,
    }));
  }

  /** Keeps a part of a photo's picture to find ways along its edges in; it is handed over. */
  async edges(bitmap: ImageBitmap): Promise<EdgePart> {
    const { width, height } = bitmap;
    const part = this.nextId++;
    const most = await this.ask<number>(
      'counting',
      (id) => ({ type: 'part', id, part, bitmap }),
      [bitmap],
    );
    this.parts.set(part, width * height * PART_BYTES);
    this.tellHeld();
    return { id: part, width, height, most };
  }

  /** A stretch of the way along an edge of a kept part, pixel by pixel, both ends with it. */
  wire(
    { id: part }: EdgePart,
    ask: WireAsk,
  ): Promise<{ x: number; y: number }[]> {
    return this.ask('counting', (id) => ({ type: 'wire', id, part, ask }));
  }

  letPartGo({ id: part }: EdgePart) {
    if (!this.parts.delete(part)) return;
    this.post('counting', { type: 'forget-part', part });
    this.tellHeld();
  }

  /** Two canvases (handed over: the page only places them) to draw lines on. */
  surface(canvases: OffscreenCanvas[]): SelectionSurface {
    const surface = this.nextId++;
    this.post('line', { type: 'canvases', surface, canvases }, canvases);
    return {
      show: (on, { id: mask }, view, ratio) =>
        this.shown('line', (turn) => ({
          type: 'show',
          surface,
          turn,
          on,
          mask,
          view,
          ratio,
        })),
      march: (on) => this.post('line', { type: 'march', surface, on }),
      close: () => this.post('line', { type: 'close', surface }),
    };
  }

  /** Keeps what a photo's picture said of itself, to paint from; its bytes are handed over. */
  keepAnswer(said: PaintedAnswer): KeptAnswer {
    const id = this.nextId++;
    this.parts.set(id, answerBytes(said));
    this.tellHeld();
    this.post(
      'counting',
      { type: 'keep-answer', answer: id, said },
      buffersOf(said),
    );
    return { id };
  }

  letAnswerGo({ id: answer }: KeptAnswer) {
    if (!this.parts.delete(answer)) return;
    this.post('counting', { type: 'forget-answer', answer });
    this.tellHeld();
  }

  /** What a kept answer says is at a point (0–1): which person (0 the leftmost), or how far (0–100); null when nothing is. */
  told({ id: answer }: KeptAnswer, x: number, y: number) {
    return this.ask<number | null>('counting', (id) => ({
      type: 'told',
      id,
      answer,
      x,
      y,
    }));
  }

  /** Two canvases (handed over: the page only places them) to paint on. */
  paintSurface(canvases: OffscreenCanvas[]): PaintSurface {
    const surface = this.nextId++;
    this.post(
      'counting',
      { type: 'paint-canvases', surface, canvases },
      canvases,
    );
    return {
      paint: (on, { id: answer }, job) =>
        this.shown('counting', (turn) => ({
          type: 'paint',
          surface,
          turn,
          on,
          answer,
          job,
        })),
      close: () => this.post('counting', { type: 'paint-close', surface }),
    };
  }

  /** Told when the worker that draws the line stopped: its masks and canvases are no more. */
  whenLost(listener: () => void): () => void {
    this.lost.line.add(listener);
    return () => this.lost.line.delete(listener);
  }

  /** Told when the other one did: what it kept to paint from, and its canvases, are no more. */
  whenPaintLost(listener: () => void): () => void {
    this.lost.counting.add(listener);
    return () => this.lost.counting.delete(listener);
  }

  /** Says what the kept masks take (again, to a render worker just started). */
  tellHeld() {
    let bytes = 0;
    for (const each of this.kept.values()) bytes += each;
    for (const each of this.parts.values()) bytes += each;
    this.held(bytes);
  }

  private post(
    of: 'line' | 'counting',
    request: SelectionWorkerRequest,
    transfer: Transferable[] = [],
  ) {
    this.pools[of].start()[0].postMessage(request, transfer);
  }

  private shown(
    of: 'line' | 'counting',
    request: (turn: number) => SelectionWorkerRequest,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const turn = this.nextId++;
      this.showing[of].set(turn, resolve);
      this.post(of, request(turn));
    });
  }

  private ask<T>(
    of: 'line' | 'counting',
    request: (id: number) => SelectionWorkerRequest,
    transfer: Transferable[] = [],
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      this.pending[of].set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.post(of, request(id), transfer);
    });
  }

  private receive(of: 'line' | 'counting', data: SelectionWorkerMessage) {
    if (data.type === 'shown') {
      this.showing[of].get(data.turn)?.(data.drawn);
      this.showing[of].delete(data.turn);
      return;
    }
    const asked = this.pending[of].get(data.id);
    if (!asked) return;
    this.pending[of].delete(data.id);
    if (data.error === undefined) asked.resolve(data.value);
    else asked.reject(new Error(data.error));
  }

  private stopped(of: 'line' | 'counting', error: Error) {
    for (const asked of this.pending[of].values()) asked.reject(error);
    this.pending[of].clear();
    for (const shown of this.showing[of].values()) shown(false);
    this.showing[of].clear();
    (of === 'line' ? this.kept : this.parts).clear();
    this.tellHeld();
    for (const listener of [...this.lost[of]]) listener();
  }
}

/** The large arrays of an answer: handed over, not copied. */
function buffersOf(said: PaintedAnswer): ArrayBuffer[] {
  const arrays =
    said.kind === 'object'
      ? said.answers.masks
      : said.kind === 'people'
        ? [said.found.classes, said.people.labels]
        : said.kind === 'depth'
          ? [said.map.data]
          : [said.data];
  return arrays.map(({ buffer }) => buffer as ArrayBuffer);
}
