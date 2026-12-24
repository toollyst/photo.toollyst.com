import type { By } from '@photo/editor';
import {
  type Area,
  type EdgeView,
  renderEngine,
  type SelectionMask,
  type SelectionSurface,
} from '@photo/engine';

/** How thick the line is, in CSS px. */
const LINE = 2;
/** Frames the picture has to stand still for it to be in its place. */
const STILL_FRAMES = 3;

/** Where the picture and the stage are on the screen, in CSS px. */
type Geometry = { picture: DOMRect; stage: DOMRect; ratio: number };

/** What a canvas was drawn for. */
type Drawn = {
  mask: SelectionMask;
  /** Where it is, as shares of the picture's box. */
  left: number;
  top: number;
  width: number;
  height: number;
  by: By;
};

export type EdgeWanted = {
  /** The selection its mask was made of. */
  area: Area;
  mask: SelectionMask;
  /** How far the selection was pushed since the mask was made. */
  by: By;
  /** Whether it is of what is selected now, not of what was until its own is drawn. */
  current: boolean;
};

/**
 * The line round a selection on the stage: two canvases over the picture
 * that a worker draws on, the one shown moving with the picture and the
 * hand (by its place alone) while the other is drawn for where they are
 * now, then the two change over. So there is never a frame without it.
 */
export class EdgeLine {
  private readonly canvases: HTMLCanvasElement[];
  private readonly surface: SelectionSurface;
  private readonly drawn: (Drawn | null)[] = [null, null];
  private front: number | null = null;
  private wanted: EdgeWanted | null = null;
  /** Shown at all: not while something else stands on the stage. */
  private on = false;
  /** What the canvas in front, or the one on its way, is drawn for. */
  private name = '';
  private busy = false;
  private frame = 0;
  private closed = false;

  /** `shown` hears each selection the line is round, once it shows. */
  constructor(
    private readonly box: HTMLElement,
    private readonly shown: (area: Area) => void,
  ) {
    this.canvases = [0, 1].map(() => {
      const canvas = document.createElement('canvas');
      canvas.style.position = 'absolute';
      // Drawn on all the same: one not displayed at all may not be.
      canvas.style.opacity = '0';
      box.append(canvas);
      return canvas;
    });
    this.surface = renderEngine.selections.surface(
      this.canvases.map((canvas) => canvas.transferControlToOffscreen()),
    );
  }

  /** What the line is round now, null for nothing; `on`: whether it shows. */
  want(wanted: EdgeWanted | null, on: boolean) {
    this.wanted = wanted;
    this.on = on;
    if (!wanted) {
      this.front = null;
      this.name = '';
      for (const canvas of this.canvases) canvas.style.opacity = '0';
      this.say();
      return;
    }
    this.say();
    // The same mask, of the selection as Undo brought it back.
    if (this.front !== null && this.showsWanted()) this.shown(wanted.area);
    this.look();
  }

  private showsWanted() {
    const { front, wanted } = this;
    return front !== null && this.drawn[front]?.mask.id === wanted?.mask.id;
  }

  /** The picture moved, or is moving: the line is drawn again where it is, once and as it comes to rest. */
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

  march(on: boolean) {
    this.surface.march(on);
  }

  close() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    this.surface.close();
    for (const canvas of this.canvases) canvas.remove();
  }

  /** Puts the line shown where the picture and the hand are, and asks for one drawn for there; where that is. */
  private place(): string {
    const { wanted, front } = this;
    const at = this.geometry();
    if (!wanted || !at || !this.on) return '';
    if (front !== null) this.lay(front);
    const view = this.viewOf(at, wanted);
    if (!view) return '';
    const name = `${wanted.mask.id} ${JSON.stringify(view.edge)}`;
    if (name !== this.name && !this.busy) void this.draw(wanted, view, name);
    this.say();
    return name;
  }

  private geometry(): Geometry | null {
    const stage = this.box.closest('[data-stage]');
    const picture = this.box.getBoundingClientRect();
    if (!stage || !picture.width || !picture.height) return null;
    return {
      picture,
      stage: stage.getBoundingClientRect(),
      ratio: window.devicePixelRatio || 1,
    };
  }

  /** The part of the picture on the stage, in whole pixels of the screen, with room for the line along its edge. */
  private viewOf(
    { picture, stage, ratio }: Geometry,
    { mask, by }: EdgeWanted,
  ): { edge: EdgeView; ratio: number; place: Omit<Drawn, 'mask'> } | null {
    const left = Math.floor(Math.max(stage.left, picture.left - LINE) * ratio);
    const top = Math.floor(Math.max(stage.top, picture.top - LINE) * ratio);
    const right = Math.ceil(
      Math.min(stage.right, picture.right + LINE) * ratio,
    );
    const bottom = Math.ceil(
      Math.min(stage.bottom, picture.bottom + LINE) * ratio,
    );
    const [width, height] = [right - left, bottom - top];
    if (width <= 0 || height <= 0) return null;
    return {
      ratio,
      edge: {
        width,
        height,
        left: picture.left * ratio - left,
        top: picture.top * ratio - top,
        scaleX: (picture.width * ratio) / mask.width,
        scaleY: (picture.height * ratio) / mask.height,
        line: Math.max(2, 2 * Math.round((LINE * ratio) / 2)),
        by,
      },
      place: {
        left: (left / ratio - picture.left) / picture.width,
        top: (top / ratio - picture.top) / picture.height,
        width: width / ratio / picture.width,
        height: height / ratio / picture.height,
        by,
      },
    };
  }

  private async draw(
    { mask }: EdgeWanted,
    view: NonNullable<ReturnType<EdgeLine['viewOf']>>,
    name: string,
  ) {
    this.busy = true;
    const on = this.front === 0 ? 1 : 0;
    const there = await this.surface.show(on, mask, view.edge, view.ratio);
    this.busy = false;
    if (this.closed) return;
    if (there && this.wanted?.mask.id === mask.id) {
      this.drawn[on] = { mask, ...view.place };
      this.lay(on);
      this.canvases[on].style.opacity = '1';
      this.canvases[1 - on].style.opacity = '0';
      this.front = on;
      this.name = name;
      this.shown(this.wanted.area);
    }
    // What came meanwhile.
    this.place();
  }

  /** A canvas in its place on the picture, moved as far as the selection was since. */
  private lay(index: number) {
    const drawn = this.drawn[index];
    if (!drawn) return;
    const { mask, by } = drawn;
    const now = this.wanted?.mask.id === mask.id ? this.wanted.by : by;
    const { style } = this.canvases[index];
    const percent = (share: number) => `${share * 100}%`;
    style.left = percent(drawn.left + (now.x - by.x) / mask.width);
    style.top = percent(drawn.top + (now.y - by.y) / mask.height);
    style.width = percent(drawn.width);
    style.height = percent(drawn.height);
  }

  /** Whether the line is there as wanted: what a test of the stage waits for. */
  private say() {
    const { wanted } = this;
    this.box.dataset.selectionEdge = !wanted
      ? 'none'
      : !this.on
        ? 'away'
        : this.busy || this.front === null || !wanted.current
          ? 'coming'
          : 'there';
  }
}
