import { type By, screenRatio } from '@photo/editor';
import { type EdgeView, type Size, sameData } from '@photo/engine';

import {
  type Geometry,
  type Place,
  type PlacedView,
  placedView,
  roundOf,
  styleOf,
} from './over-place';

/** Frames the picture has to stand still for it to be in its place. */
const STILL_FRAMES = 3;
/** Nothing else wanted for this long (ms), what was drawn roughly is drawn as it is. */
const RESTED = 150;

/** What is drawn over the picture now. */
export type Over = {
  /** Which it is: the same is drawn once for a view. */
  name: string;
  /** The whole picture's, in its pixels. */
  size: Size;
  /** How far it was pushed since it was made, in the picture's pixels. */
  by: By;
  /** Whether it is what it should be now, not what was until that is there. */
  current: boolean;
};

/** What a canvas was drawn for, and where it is. */
type Drawn = Pick<Over, 'name' | 'size' | 'by'> & {
  place: Place;
  /** The view it was drawn for, as text. */
  edge: string;
};

/** `near`: there, but drawn roughly while the hand moves. */
export type OverState = 'none' | 'away' | 'coming' | 'near' | 'there';

type Drawing<Wanted> = {
  /**
   * Draws it for a view on canvas `on` (0 or 1): true once it is there,
   * false when it can't be any more; 'rough' when it had to be quick, and is
   * asked for again as `rested`, once nothing else was wanted for a moment:
   * that is aborted when something is. `over`: that canvas shows, and it is
   * drawn over what is on it (`goesOn`): no frame is waited for.
   */
  draw: (
    on: number,
    wanted: Wanted,
    view: EdgeView,
    ratio: number,
    rested: AbortSignal | null,
    over: boolean,
  ) => Promise<boolean | 'rough'>;
  /** What is wanted is there. */
  shown?: (wanted: Wanted) => void;
  /** Whether it is there as wanted: what a test of the stage waits for. */
  say: (state: OverState) => void;
  /** Whether what another came after meanwhile is shown all the same: the hand is followed, a little behind. */
  late?: (wanted: Wanted) => boolean;
  /**
   * Whether it goes on from what shows, as a stroke under the hand does:
   * drawn for the same place, it is drawn over that on its own canvas, and
   * seen as soon as the worker is done, not once the window heard of it.
   */
  goesOn?: (wanted: Wanted, shown: string) => boolean;
};

/**
 * What a worker draws over the picture on the stage: two canvases, the one
 * shown moving with the picture and the hand (by its place alone) while
 * the other is drawn for where they are now, then the two change over. So
 * there is never a frame without it.
 */
export class OverPicture<Wanted extends Over> {
  private readonly canvases: HTMLCanvasElement[];
  private readonly drawing: Drawing<Wanted>;
  private readonly drawn: (Drawn | null)[] = [null, null];
  private front: number | null = null;
  private wanted: Wanted | null = null;
  /** Shown at all: not while something else stands on the stage. */
  private on = false;
  /** What the canvas in front, or the one on its way, is drawn for. */
  private name = '';
  private busy = false;
  /** What shows is drawn roughly: again, once the hand rests. */
  private rough = false;
  private resting = 0;
  /** What is drawn again as it is, the hand at rest. */
  private rested: AbortController | null = null;
  private frame = 0;
  private closed = false;
  /** All of the picture, small, round the one that shows: what of it is newly on the stage has this until that is drawn there. */
  private readonly under: HTMLCanvasElement | null;

  constructor(
    private readonly box: HTMLElement,
    /** Handed the two canvases to draw on, and the one under them. */
    make: (canvases: OffscreenCanvas[]) => Drawing<Wanted>,
    { whole = false }: { whole?: boolean } = {},
  ) {
    const canvasIn = () => {
      const canvas = document.createElement('canvas');
      canvas.style.position = 'absolute';
      // Drawn on all the same: one not displayed at all may not be.
      canvas.style.opacity = '0';
      box.append(canvas);
      return canvas;
    };
    this.under = whole ? canvasIn() : null;
    if (this.under) {
      const { style } = this.under;
      style.inset = '0';
      style.width = '100%';
      style.height = '100%';
    }
    this.canvases = [canvasIn(), canvasIn()];
    this.drawing = make(
      [...this.canvases, ...(this.under ? [this.under] : [])].map((canvas) =>
        canvas.transferControlToOffscreen(),
      ),
    );
  }

  /** What is drawn now, null for nothing; `on`: whether it shows. */
  want(wanted: Wanted | null, on: boolean) {
    this.wanted = wanted;
    this.on = on;
    if (!wanted) {
      this.front = null;
      this.name = '';
      for (const canvas of this.canvases) canvas.style.opacity = '0';
      if (this.under) this.under.style.opacity = '0';
      this.say();
      return;
    }
    this.say();
    // The same, of the selection as Undo brought it back.
    if (this.front !== null && this.drawn[this.front]?.name === wanted.name) {
      this.drawing.shown?.(wanted);
    }
    this.look();
  }

  /** The picture moved, or is moving: it is drawn again where that is, once and as it comes to rest. */
  look() {
    if (this.frame || this.closed) return;
    let still = 0;
    let last = '';
    const step = () => {
      this.frame = 0;
      const now = this.place();
      still = now === last ? still + 1 : 0;
      last = now;
      if (still < STILL_FRAMES) this.frame = requestAnimationFrame(step);
    };
    step();
  }

  close() {
    this.closed = true;
    this.rested?.abort();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.resting);
    for (const canvas of this.canvases) canvas.remove();
    this.under?.remove();
  }

  /** Puts what is shown where the picture and the hand are, and asks for one drawn for there; where that is. */
  private place(): string {
    const { wanted, front } = this;
    // Where it is costs a layout: not asked while nothing shows.
    const at = wanted && this.on && this.geometry();
    if (!wanted || !at) return '';
    if (front !== null) {
      this.lay(front);
      this.surround(front, at);
    }
    const view = placedView(at, wanted.size, wanted.by);
    if (!view) return '';
    const name = nameOf(wanted, view.edge);
    if (name !== this.name) {
      if (this.busy) this.rested?.abort();
      else void this.draw(wanted, view, name);
    }
    this.say();
    // Moved with the picture it may be drawn the same: that still moves.
    return `${name} ${at.picture.left} ${at.picture.top}`;
  }

  private geometry(): Geometry | null {
    const stage = this.box.closest('[data-stage]');
    const picture = this.box.getBoundingClientRect();
    if (!stage || !picture.width || !picture.height) return null;
    const { left, top } = stage.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = stage;
    return {
      picture,
      stage: { left, top, width, height },
      ratio: screenRatio(),
    };
  }

  private async draw(
    wanted: Wanted,
    view: PlacedView,
    name: string,
    rested: AbortController | null = null,
  ) {
    this.busy = true;
    this.rested = rested;
    const { front } = this;
    const over = front !== null && !rested && this.goesOn(wanted, view);
    const on = over ? front : front === 0 ? 1 : 0;
    const { signal } = rested ?? { signal: null };
    const drawing = this.drawing.draw(
      on,
      wanted,
      view.edge,
      view.ratio,
      signal,
      over,
    );
    // Left for what the hand wants now, it isn't waited for: that is drawn
    // after it, on the same canvas, which doesn't show.
    const there = await (signal
      ? Promise.race([drawing, givenUp(signal)])
      : drawing);
    this.busy = false;
    this.rested = null;
    if (this.closed) return;
    const now = this.wanted;
    this.rough = there === 'rough';
    if (!there) {
      // Gone before its turn: not asked for again. Left for what came, it is, were that the same.
      this.name = rested?.signal.aborted ? '' : name;
    } else if (
      now &&
      (now.name === wanted.name || this.drawing.late?.(wanted))
    ) {
      const { name: which, size, by } = wanted;
      this.drawn[on] = {
        name: which,
        size,
        by,
        place: view.place,
        edge: JSON.stringify(view.edge),
      };
      this.lay(on);
      this.canvases[on].style.opacity = '1';
      this.canvases[1 - on].style.opacity = '0';
      if (this.under) this.under.style.opacity = '1';
      this.front = on;
      this.name = name;
      if (now.name === wanted.name) this.drawing.shown?.(now);
    }
    // What came meanwhile.
    this.place();
    if (this.rough && !this.busy) this.rest();
  }

  /** Whether what shows can be drawn over with this: it is of the same, and the canvas is where it is to be. */
  private goesOn(wanted: Wanted, { place, edge }: PlacedView): boolean {
    const shown = this.front === null ? null : this.drawn[this.front];
    return (
      !!shown &&
      shown.edge === JSON.stringify(edge) &&
      sameData(shown.place, place) &&
      sameData(shown.by, wanted.by) &&
      !!this.drawing.goesOn?.(wanted, shown.name)
    );
  }

  /** Draws what was drawn roughly as it is, unless something else is wanted by then. */
  private rest() {
    clearTimeout(this.resting);
    const { name } = this;
    this.resting = window.setTimeout(() => {
      if (this.busy || !this.rough || this.name !== name) return;
      const { wanted } = this;
      const at = this.geometry();
      const view =
        wanted && this.on && at && placedView(at, wanted.size, wanted.by);
      if (wanted && view && nameOf(wanted, view.edge) === name) {
        void this.draw(wanted, view, name, new AbortController());
        this.say();
      }
    }, RESTED);
  }

  /** A canvas in its place on the picture, moved as far as what it is of was since. */
  private lay(index: number) {
    const drawn = this.drawn[index];
    if (!drawn) return;
    const { name, size, by, place } = drawn;
    const now = this.wanted?.name === name ? this.wanted.by : by;
    Object.assign(
      this.canvases[index].style,
      styleOf({
        ...place,
        left: place.left + (now.x - by.x) / size.width,
        top: place.top + (now.y - by.y) / size.height,
      }),
    );
  }

  /** The small one shows round a canvas and not under it, as that is on the screen now. */
  private surround(index: number, { picture, ratio }: Geometry) {
    if (!this.under) return;
    const over = this.canvases[index].getBoundingClientRect();
    // Glided by transform alone (`glide`), nothing is on whole pixels of the
    // screen: a px into it on the way, sooner than a line of the bare photo.
    const glides = this.box.closest('[data-stage-now]')?.getAnimations();
    const into = glides?.length ? 1 : 0;
    this.under.style.clipPath = roundOf(
      {
        left: over.left + into,
        top: over.top + into,
        right: over.right - into,
        bottom: over.bottom - into,
      },
      picture,
      ratio,
    );
  }

  private say() {
    this.drawing.say(this.state());
  }

  private state(): OverState {
    const { wanted, front } = this;
    if (!wanted) return 'none';
    if (!this.on) return 'away';
    if (front === null || !wanted.current) return 'coming';
    const late = this.drawn[front]?.name !== wanted.name;
    if (this.rough && !late) return 'near';
    return this.busy || (this.drawing.late?.(wanted) && late)
      ? 'coming'
      : 'there';
  }
}

const givenUp = (signal: AbortSignal) =>
  new Promise<false>((leave) => {
    signal.addEventListener('abort', () => leave(false), { once: true });
  });

const nameOf = (wanted: Over, view: EdgeView) =>
  `${wanted.name} ${JSON.stringify(view)}`;
