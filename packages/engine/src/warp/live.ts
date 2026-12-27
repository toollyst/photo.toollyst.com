import type { Size, Stroke } from '../core/types';
import { planesField, warpPlanes } from '../filters/perspective-warp';
import { type PuppetMode, pinsOf, puppetField } from '../filters/puppet';
import { finish } from '../selection/edging/plane';
import {
  type Bent,
  type BrushRules,
  copyOf,
  FieldBrush,
  HOLDING,
  sideFor,
  untouched,
} from './brush';
import { eased, type LiquifyField } from './field';
import { type ReadBox, type ReadView, readSteps } from './read';

/*
 * The photo as a hand bends it, in the screen's own pixels: what is moved
 * is worked out from the picture without the bend, as the screen shows it,
 * only where a stroke came since, and coarser while it moves when that is
 * a lot. The field is the one the photo is drawn with once the hand lets
 * go, so nothing jumps then. Pure.
 */

/** Where the photo lies on what is seen of it: pixels of the view to one of its own, and where its first one is. */
export type LiveView = {
  width: number;
  height: number;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
};

export type LivePicture = {
  view: LiveView;
  /** The photo's own size. */
  size: Size;
  /** The picture without the bend, a pixel of the view each (RGBA). What is bent alone, on a layer: as solid as that is there. */
  base: Uint8ClampedArray;
  /** What shows where that isn't: the picture without the layer; null when all of the photo is bent. */
  under: Uint8ClampedArray | null;
  /** How much of each place may be bent, 0–255, as it lies; null: all of it. */
  within?: Uint8Array | null;
};

/** A stroke and what it is told by from one message to the next. */
export type Told = { id: number; stroke: Stroke };

export type LiveBend =
  | {
      kind: 'strokes';
      /** On the photo, the first first, and then what is under the hand. */
      strokes: readonly Told[];
      live: Told | null;
      rules: BrushRules;
      /** 0–100. */
      amount: number;
    }
  | {
      kind: 'pins';
      pins: readonly Stroke[];
      mode: PuppetMode;
      reach: number;
    }
  | {
      kind: 'planes';
      planes: readonly Stroke[];
      warped: readonly Stroke[];
    };

/** Pixels worked out for a box: `every` th of the view's each way. */
export type LivePixels = {
  box: ReadBox;
  every: number;
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
};

/** Cells between the places a bend all over is worked out at while it moves. */
const COARSE = 16;

const around = (a: ReadBox | null, b: ReadBox | null): ReadBox | null =>
  a && b
    ? {
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom),
      }
    : (a ?? b);

/** The strokes laid so far, those of the photo and the one under the hand. */
class LaidStrokes {
  private readonly brush: FieldBrush;
  readonly bent: Bent;
  private ids: number[] = [];
  /** As it was before the last one: for Undo. */
  private before: { ids: number[]; bent: Bent } | null = null;
  private hand: {
    id: number;
    so: ReturnType<FieldBrush['goOn']>;
    points: number;
  } | null = null;

  constructor(
    readonly key: string,
    size: Size,
    side: number,
    private readonly rules: BrushRules,
    from?: Bent,
  ) {
    this.bent = from ?? untouched(size.width, size.height, side);
    this.brush = new FieldBrush(this.bent, rules);
  }

  /** Whether `ids` go on from those laid; else it takes another. */
  private follows(ids: readonly number[]) {
    return this.ids.every((id, i) => ids[i] === id);
  }

  /** The same without the last stroke, when that is what `ids` are. */
  undone(ids: readonly number[]): LaidStrokes | null {
    const { before } = this;
    if (
      !before ||
      before.ids.length !== ids.length ||
      !before.ids.every((id, i) => ids[i] === id)
    ) {
      return null;
    }
    const side = Math.max(before.bent.width, before.bent.height);
    const again = new LaidStrokes(
      this.key,
      before.bent,
      side,
      this.rules,
      before.bent,
    );
    again.ids = before.ids;
    return again;
  }

  /** Lays what isn't laid yet; false when what is laid isn't what these begin with. */
  lay(strokes: readonly Told[], live: Told | null): boolean {
    const all = live ? [...strokes, live] : strokes;
    const ids = all.map(({ id }) => id);
    if (!this.follows(ids)) return false;
    const known = this.ids.length;
    if (this.hand && ids[known - 1] === this.hand.id) {
      // Gone on with, or let go of: its end may be another by now.
      const { stroke } = all[known - 1];
      const { length } = stroke.points;
      if (length < this.hand.points) return false;
      if (length > this.hand.points) {
        this.hand.so = this.brush.goOn(stroke, this.hand.so);
        this.hand.points = length;
      }
    }
    for (const each of all.slice(known)) {
      this.before = { ids: this.ids, bent: copyOf(this.bent) };
      const so = this.brush.goOn(each.stroke, null);
      this.ids = [...this.ids, each.id];
      this.hand = { id: each.id, so, points: each.stroke.points.length };
    }
    return true;
  }

  changed(): ReadBox | null {
    const cells = this.brush.takeChanged();
    if (!cells) return null;
    const [left, top, right, bottom] = cells;
    return { left, top, right: right + 1, bottom: bottom + 1 };
  }
}

export class LiveWarp {
  private picture: LivePicture | null = null;
  private laid: LaidStrokes | null = null;
  private field: LiquifyField | null = null;
  private clear = false;
  /** What is held is by these strokes, as far as they go. */
  heldBy = '';

  /** Another picture, or another view of it: what was shown of the one before is gone. */
  setPicture(picture: LivePicture | null) {
    this.picture = picture;
  }

  get view(): LiveView | null {
    return this.picture?.view ?? null;
  }

  /** How far each cell is held where it is; null when none is. */
  get held(): { width: number; height: number; held: Float32Array } | null {
    const { laid } = this;
    if (!laid?.bent.held) return null;
    const { width, height, held } = laid.bent;
    return { width, height, held };
  }

  /** Bends the picture so, and gives what of the view is another picture for it; `all`: every place it is bent at. */
  bend(bend: LiveBend, { moving, all }: { moving: boolean; all: boolean }) {
    const { picture } = this;
    if (!picture) return null;
    const { width, height } = picture.size;
    if (bend.kind !== 'strokes') {
      const step = moving ? COARSE : undefined;
      this.laid = null;
      this.clear = bend.kind === 'planes';
      this.field =
        bend.kind === 'pins'
          ? puppetField(pinsOf(bend.pins), width, height, bend.mode, {
              reach: 1 / bend.reach,
              sharp: true,
              step,
            })
          : planesField(
              warpPlanes(bend.planes, bend.warped, width, height),
              width,
              height,
              step,
            );
      return this.whole();
    }
    const { strokes, live, rules, amount } = bend;
    const every = live ? [...strokes, live] : strokes;
    const side = sideFor(
      every.map(({ stroke }) => stroke),
      width,
      height,
      rules,
    );
    const key = JSON.stringify([width, height, side, rules]);
    this.heldBy = every
      .filter(({ stroke: { mode } }) => mode && HOLDING.has(mode))
      .map(({ id, stroke }) => `${id}:${stroke.points.length}`)
      .join();
    const was = this.laid;
    let laid = was?.key === key ? was : null;
    let anew = all || !laid;
    if (laid && !laid.lay(strokes, live)) {
      laid = laid.undone(every.map(({ id }) => id));
      laid?.lay(strokes, live);
      anew = true;
    }
    if (!laid) {
      laid = new LaidStrokes(key, picture.size, side, rules);
      laid.lay(strokes, live);
    }
    this.laid = laid;
    this.clear = false;
    const { held: _, ...field } = laid.bent;
    const eases = amount < 100;
    this.field = eases ? eased(field, amount / 100) : field;
    const cells = laid.changed();
    if (anew) return this.whole();
    return cells && this.inView(cells);
  }

  /** The view's pixels some cells of the field are under, a cell more each way. */
  private inView(cells: ReadBox): ReadBox | null {
    const { picture, field } = this;
    if (!picture || !field) return null;
    const { view, size } = picture;
    const kx = (size.width * view.scaleX) / field.width;
    const ky = (size.height * view.scaleY) / field.height;
    const box = {
      left: Math.max(0, Math.floor(view.left + (cells.left - 1) * kx)),
      top: Math.max(0, Math.floor(view.top + (cells.top - 1) * ky)),
      right: Math.min(
        view.width,
        Math.ceil(view.left + (cells.right + 1) * kx),
      ),
      bottom: Math.min(
        view.height,
        Math.ceil(view.top + (cells.bottom + 1) * ky),
      ),
    };
    return box.right > box.left && box.bottom > box.top ? box : null;
  }

  private whole(): ReadBox | null {
    const { picture } = this;
    if (!picture) return null;
    const { width, height } = this.field ?? picture.size;
    if (this.field)
      return this.inView({ left: 0, top: 0, right: width, bottom: height });
    const { view } = picture;
    return { left: 0, top: 0, right: view.width, bottom: view.height };
  }

  /** The photo's own size; null without a picture. */
  get size(): Size | null {
    return this.picture?.size ?? null;
  }

  /** The box round two. */
  joined(a: ReadBox | null, b: ReadBox | null): ReadBox | null {
    return around(a, b);
  }

  /** What was bent is let go of. */
  forget() {
    this.laid = null;
    this.field = null;
  }

  /** The picture as it is bent, in a box of the view: a pixel each, as the photo is drawn, or one for `every` few. */
  pixels(box: ReadBox, every: number): LivePixels | null {
    const { picture, field } = this;
    if (!picture) return null;
    const { view, size, base, under, within: may } = picture;
    const width = Math.ceil((box.right - box.left) / every);
    const height = Math.ceil((box.bottom - box.top) / every);
    const data = new Uint8ClampedArray(width * height * 4);
    const out = { box, every, width, height, data };
    /** The whole pixels the photo is on. */
    const within = {
      left: Math.max(0, Math.ceil(view.left - 0.01)),
      top: Math.max(0, Math.ceil(view.top - 0.01)),
      right: Math.min(
        view.width,
        Math.floor(view.left + size.width * view.scaleX + 0.01),
      ),
      bottom: Math.min(
        view.height,
        Math.floor(view.top + size.height * view.scaleY + 0.01),
      ),
    };
    const on: LiquifyField = field ?? {
      width: 2,
      height: 2,
      dx: new Float32Array(4),
      dy: new Float32Array(4),
      touched: [0, 0, 1, 1],
    };
    const kx = on.width / (size.width * view.scaleX);
    const ky = on.height / (size.height * view.scaleY);
    const at: ReadView = {
      kx,
      ky,
      x: -view.left * kx,
      y: -view.top * ky,
      within,
    };
    const whole = { width: view.width, height: view.height };
    if (every === 1) {
      const part = {
        data: base,
        left: 0,
        top: 0,
        wide: view.width,
        high: view.height,
      };
      const by = { sharp: true, clear: this.clear, view: at };
      finish(readSteps(part, on, whole, box, data, by));
    } else this.coarsely(on, at, out);
    if (under) over(data, under, out, view.width);
    if (may) keepOut(out, picture, may);
    return out;
  }

  /** The nearest pixel for one of every few: seen for as long as it moves. */
  private coarsely(
    { width: fw, height: fh, dx, dy }: LiquifyField,
    { kx, ky, x: ox, y: oy, within }: ReadView,
    { box, every, width, height, data }: LivePixels,
  ) {
    const { base, view } = this.picture as LivePicture;
    const words = new Uint32Array(
      base.buffer,
      base.byteOffset,
      view.width * view.height,
    );
    const out = new Uint32Array(data.buffer);
    const { clear } = this;
    for (let j = 0; j < height; j++) {
      const y = box.top + (j + 0.5) * every;
      const fy = Math.min(fh - 1.001, Math.max(0, y * ky + oy - 0.5));
      const j0 = Math.floor(fy);
      const v = fy - j0;
      const above = j0 * fw;
      const below = above + fw;
      for (let i = 0; i < width; i++) {
        const x = box.left + (i + 0.5) * every;
        const fx = Math.min(fw - 1.001, Math.max(0, x * kx + ox - 0.5));
        const i0 = fx | 0;
        const u = fx - i0;
        const a = (1 - u) * (1 - v);
        const b = u * (1 - v);
        const c = (1 - u) * v;
        const d = u * v;
        const sx =
          x +
          (dx[above + i0] * a +
            dx[above + i0 + 1] * b +
            dx[below + i0] * c +
            dx[below + i0 + 1] * d) /
            kx;
        const sy =
          y +
          (dy[above + i0] * a +
            dy[above + i0 + 1] * b +
            dy[below + i0] * c +
            dy[below + i0 + 1] * d) /
            ky;
        let px = Math.floor(sx);
        let py = Math.floor(sy);
        if (
          px < within.left ||
          py < within.top ||
          px >= within.right ||
          py >= within.bottom
        ) {
          if (clear) continue;
          px = Math.min(within.right - 1, Math.max(within.left, px));
          py = Math.min(within.bottom - 1, Math.max(within.top, py));
        }
        out[j * width + i] = words[py * view.width + px];
      }
    }
  }
}

/** Brings back what isn't to be bent, as much of it as isn't. */
function keepOut(
  { box, every, width, height, data }: LivePixels,
  { view, base, under }: LivePicture,
  may: Uint8Array,
) {
  for (let j = 0; j < height; j++) {
    const y = Math.min(box.bottom - 1, box.top + j * every + (every >> 1));
    for (let i = 0; i < width; i++) {
      const x = Math.min(box.right - 1, box.left + i * every + (every >> 1));
      const at = y * view.width + x;
      if (may[at] === 255) continue;
      const m = may[at] / 255;
      const o = (j * width + i) * 4;
      const from = at * 4;
      const solid = under ? base[from + 3] / 255 : 1;
      for (let c = 0; c < 4; c++) {
        const was = under
          ? c === 3
            ? Math.max(base[from + 3], under[from + 3])
            : base[from + c] * solid + under[from + c] * (1 - solid)
          : base[from + c];
        data[o + c] = data[o + c] * m + was * (1 - m);
      }
    }
  }
}

/** Puts what is bent alone over what shows without it. */
function over(
  data: Uint8ClampedArray,
  under: Uint8ClampedArray,
  { box, every, width, height }: LivePixels,
  wide: number,
) {
  for (let j = 0; j < height; j++) {
    const y = Math.min(box.bottom - 1, box.top + j * every + (every >> 1));
    for (let i = 0; i < width; i++) {
      const x = Math.min(box.right - 1, box.left + i * every + (every >> 1));
      const o = (j * width + i) * 4;
      const a = data[o + 3] / 255;
      if (a === 1) continue;
      const u = (y * wide + x) * 4;
      const b = (under[u + 3] / 255) * (1 - a);
      const all = a + b;
      for (let c = 0; c < 3; c++) {
        data[o + c] = all ? (data[o + c] * a + under[u + c] * b) / all : 0;
      }
      data[o + 3] = all * 255;
    }
  }
}
