import type { Size } from '../core/types';
import { drawGrid } from '../render/mask/area';
import { paintStrokes } from '../render/mask/mask-shapes';
import { colorMask } from '../render/mask/select-color';
import {
  type MaskAnswer,
  type Paint,
  type PaintedAnswer,
  type PaintJob,
  PEOPLE_PAINT_SIDE,
} from '../selection/answers';
import { depthRange } from '../selection/depth';
import { type DepthColors, depthView } from '../selection/depth-view';
import type { EdgeView } from '../selection/edge';
import type { Steps } from '../selection/edging/plane';
import {
  type EdgePaint,
  paintSeen,
  seenWhole,
  showsAll,
  wholeView,
} from '../selection/edging/views';
import { answerOf } from '../selection/objects';
import { paintOf, seenMask } from '../selection/painted';
import { peopleMask } from '../selection/people';
import type { Laid } from '../selection/spread/lay';
import type { SpreadStroke } from '../selection/spread/strokes';
import type { EdgePaintJob, Edging } from './edging';
import { afterFrame } from './marching';
import { MaskView } from './mask-view';
import { Rubbing, type SpreadPaint } from './rubbing';

/*
 * Selection worker only. What a press would select, painted on the stage's
 * own canvases before it is pressed: from what the picture said of itself
 * (`selection/answers.ts`), kept here, so nothing is asked of the photo as
 * the hand moves. Drawn as the selection is, for the pixels of the screen.
 */

const contextOf = (canvas: OffscreenCanvas, read = false) => {
  const context = canvas.getContext('2d', { willReadFrequently: read });
  if (!context) throw new Error('Canvas is not available.');
  return context;
};

/** A canvas's picture, all of it. */
function put(
  canvas: OffscreenCanvas,
  paint: Uint8ClampedArray<ArrayBuffer>,
  { width, height }: Size,
) {
  // Sized anew it is made anew: only where it is another size.
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  contextOf(canvas).putImageData(new ImageData(paint, width, height), 0, 0);
}

const colors = new Map<string, readonly [number, number, number]>();
/** A CSS color's channels. */
function channelsOf(color: string): readonly [number, number, number] {
  const known = colors.get(color);
  if (known) return known;
  const context = contextOf(new OffscreenCanvas(1, 1), true);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  const channels = [red, green, blue] as const;
  colors.set(color, channels);
  return channels;
}

/** One answer, and what was last worked out of it: the view alone may move. */
class Kept {
  private grids: { of: string; data: Uint8ClampedArray } | null = null;
  /** The pixels a color picks, written over by the next. */
  private chosen: { of: string; mask: Uint8Array<ArrayBuffer> } | null = null;

  /** A mask as the last two views of it show it, the last one last. */
  private readonly views = new Map<string, MaskView>();

  /** Strokes rubbed over it, where it is a picture's pixels. */
  private rubbing: Rubbing | null = null;

  constructor(readonly answer: PaintedAnswer) {}

  /** Bytes the strokes rubbed over it take. */
  get bytes() {
    return this.rubbing?.bytes ?? 0;
  }

  rub(): Rubbing {
    const { answer } = this;
    if (answer.kind !== 'pixels') {
      throw new Error('This is painted from another answer.');
    }
    this.rubbing ??= new Rubbing(answer);
    return this.rubbing;
  }

  private worked(of: string, make: () => Uint8ClampedArray) {
    if (this.grids?.of !== of) this.grids = { of, data: make() };
    return this.grids.data;
  }

  /** The grid a model's answer is, a byte a cell, and the part of the picture (0–1) it is over. */
  private grid(what: Paint, size: Size) {
    const { answer } = this;
    if (answer.kind === 'object' && what.kind === 'object') {
      const { width, height, view } = answer.answers;
      const { mask } = answerOf(answer.answers, what.take);
      return { width, height, data: mask, at: view };
    }
    const at = { x: 0, y: 0, width: 1, height: 1 };
    if (answer.kind === 'depth' && what.kind === 'depth') {
      const { width, height, data } = answer.map;
      const { near, far, feather } = what;
      return {
        width,
        height,
        data: this.worked(`${near} ${far} ${feather}`, () =>
          depthRange(data, near, far, feather),
        ),
        at,
      };
    }
    if (answer.kind === 'people' && what.kind === 'people') {
      const scale = Math.min(
        1,
        PEOPLE_PAINT_SIDE / Math.max(size.width, size.height),
      );
      const width = Math.max(1, Math.round(size.width * scale));
      const height = Math.max(1, Math.round(size.height * scale));
      // Teeth are told by their color alone: what is asked for never has them.
      const { person, parts } = what;
      return {
        width,
        height,
        data: this.worked(`${person} ${parts} ${width}×${height}`, () =>
          peopleMask(
            answer.found,
            answer.people,
            person,
            parts,
            new Uint8ClampedArray(0),
            width,
            height,
          ),
        ),
        at,
      };
    }
    return null;
  }

  /** The depths themselves on canvas `on`, those in focus in a color of their own. */
  look(
    on: OffscreenCanvas,
    what: Extract<Paint, { kind: 'focus' }>,
    size: Size,
    view: EdgeView,
    colors: DepthColors<string>,
  ) {
    const { answer } = this;
    if (answer.kind !== 'depth') {
      throw new Error('This is painted from another answer.');
    }
    const { width, height } = answer.map;
    const { span, strokes, focus, range, fade } = what;
    const cells = new OffscreenCanvas(width, height);
    const context = contextOf(cells, true);
    let painted: Uint8ClampedArray | null = null;
    if (strokes.length) {
      paintStrokes(context, strokes, width, height);
      painted = context.getImageData(0, 0, width, height).data;
    }
    const paint = depthView(
      answer.map,
      { focus, range, fade },
      span,
      {
        near: channelsOf(colors.near),
        far: channelsOf(colors.far),
        sharp: channelsOf(colors.sharp),
      },
      painted,
    );
    context.putImageData(new ImageData(paint, width, height), 0, 0);
    on.width = view.width;
    on.height = view.height;
    const shown = contextOf(on);
    shown.imageSmoothingQuality = 'high';
    shown.drawImage(
      cells,
      view.left,
      view.top,
      size.width * view.scaleX,
      size.height * view.scaleY,
    );
  }

  /** How much of what is under each of the screen's pixels is in it. */
  seen(what: Paint, size: Size, view: EdgeView): Uint8ClampedArray {
    const { answer } = this;
    if (answer.kind === 'pixels' && what.kind === 'color') {
      const { data, width, height } = answer;
      const { x, y, tolerance, contiguous } = what;
      const of = `${x} ${y} ${tolerance} ${contiguous}`;
      if (this.chosen?.of !== of) {
        const mask = colorMask(data, width, height, what, this.chosen?.mask);
        this.chosen = { of, mask };
      }
      return seenMask(this.chosen.mask, answer, view);
    }
    const grid = this.grid(what, size);
    if (!grid) throw new Error('This is painted from another answer.');
    const canvas = new OffscreenCanvas(view.width, view.height);
    const context = contextOf(canvas, true);
    const wide = size.width * view.scaleX;
    const high = size.height * view.scaleY;
    // The model may see past the picture: nothing there is selected.
    context.beginPath();
    context.rect(view.left, view.top, wide, high);
    context.clip();
    drawGrid(context, grid, {
      x: view.left + grid.at.x * wide,
      y: view.top + grid.at.y * high,
      width: grid.at.width * wide,
      height: grid.at.height * high,
    });
    const { data } = context.getImageData(0, 0, view.width, view.height);
    const mask = new Uint8ClampedArray(view.width * view.height);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3];
    return mask;
  }

  /** A layer's mask as a view shows it, with what was painted on it since; `look`: what strokes with an auto mask look at. */
  mask(
    what: Extract<Paint, { kind: 'mask' }>,
    size: Size,
    view: EdgeView,
    look: Kept | undefined,
  ): Uint8ClampedArray {
    const { answer } = this;
    if (answer.kind !== 'mask') {
      throw new Error('This is painted from another answer.');
    }
    // The part on the stage and all of it small are painted in turn.
    const { left, top, scaleX, scaleY, width, height } = view;
    const of = `${left} ${top} ${scaleX} ${scaleY} ${width}×${height}`;
    let shown = this.views.get(of);
    if (!shown) {
      // One kept as a single pixel, all of it or nothing, is as good as whole.
      const { data } = seenWhole(answer.data, answer, {
        ...view,
        scaleX: (scaleX * size.width) / answer.width,
        scaleY: (scaleY * size.height) / answer.height,
      });
      const mask = new Uint8ClampedArray(data.buffer);
      shown = new MaskView(mask, size, view);
      const [first] = this.views.keys();
      if (this.views.size > 1) this.views.delete(first);
    }
    this.views.delete(of);
    this.views.set(of, shown);
    const seen = look?.answer.kind === 'pixels' ? look.answer : null;
    return shown.painted(what.strokes, seen);
  }

  /** What is at a point (0–1): which person, or how far; null when nothing is. */
  told(x: number, y: number): number | null {
    const { answer } = this;
    const cell = ({ width, height }: Size) =>
      Math.min(height - 1, Math.max(0, Math.floor(y * height))) * width +
      Math.min(width - 1, Math.max(0, Math.floor(x * width)));
    if (answer.kind === 'depth') return answer.map.data[cell(answer.map)];
    if (answer.kind !== 'people') return null;
    const person = answer.people.labels[cell(answer.found)];
    return person < 0 ? null : person;
  }
}

/** What pictures said of themselves, and the canvases it is painted on. */
export class Painting {
  private readonly answers = new Map<number, Kept>();
  private readonly surfaces = new Map<number, OffscreenCanvas[]>();
  /** What is on the canvas under the two of a surface. */
  private readonly under = new Map<number, { name: string; as: EdgePaint }>();

  keep(id: number, answer: PaintedAnswer) {
    this.answers.set(id, new Kept(answer));
  }

  forget(id: number) {
    this.answers.delete(id);
  }

  /** A mask kept, by its number. */
  private maskOf(id: number | null): MaskAnswer | null {
    const answer = id === null ? null : this.answers.get(id)?.answer;
    return answer?.kind === 'mask' ? answer : null;
  }

  /** Bytes the strokes rubbed over pictures take. */
  get bytes(): number {
    let bytes = 0;
    for (const each of this.answers.values()) bytes += each.bytes;
    return bytes;
  }

  /** What a stroke let go of takes, a copy to hand over. */
  laid(id: number, what: SpreadPaint): Laid | null {
    const kept = this.answers.get(id);
    if (!kept) throw new Error('What it was found on is gone.');
    const laid = kept.rub().laidBy(what, this.maskOf(what.under));
    return laid && { ...laid, data: laid.data.slice() };
  }

  /** Makes ready for a stroke that begins there, or goes on from there (`Rubbing.ready`). */
  *ready(id: number, stroke: () => SpreadStroke): Steps<void> {
    const kept = this.answers.get(id);
    if (kept) yield* kept.rub().ready(stroke);
  }

  told(id: number, x: number, y: number): number | null {
    return this.answers.get(id)?.told(x, y) ?? null;
  }

  open(surface: number, canvases: OffscreenCanvas[]) {
    this.surfaces.set(surface, canvases);
  }

  close(surface: number) {
    this.surfaces.delete(surface);
    this.under.delete(surface);
  }

  /** Paints a view of an edge on canvas `on` of a surface, and all of it small on the third; false when either is gone. */
  *edge(
    surface: number,
    on: number,
    edging: Edging,
    edge: number,
    job: EdgePaintJob,
    shown: () => void,
  ): Steps<boolean> {
    const canvases = this.surfaces.get(surface);
    const canvas = canvases?.[on];
    if (!canvas) return false;
    const { view, as, color, under } = job;
    const channels = channelsOf(color);
    const paint = yield* edging.paint(edge, job, channels);
    if (!paint) return false;
    put(canvas, paint, view);
    const small = canvases[2];
    const there = this.under.get(surface);
    // With all of it in the view there is nothing beside that for the small
    // one to cover: it is painted with the first view that leaves some out.
    if (
      small &&
      under &&
      there?.name !== under.name &&
      !(job.shown.kind === 'look' && there?.as === as) &&
      !edging.showsAll(edge, view)
    ) {
      const all = edging.paintAll(edge, job, channels);
      if (all) {
        put(small, all, under);
        this.under.set(surface, { name: under.name, as });
      }
    }
    afterFrame(shown);
    return true;
  }

  /** Paints on canvas `on` of a surface; false when the answer or the surface is gone. */
  paint(
    surface: number,
    on: number,
    id: number,
    { what, size, view, color, depth, reach, under, over }: PaintJob,
    shown: () => void,
  ): boolean {
    const canvases = this.surfaces.get(surface);
    const canvas = canvases?.[on];
    const kept = this.answers.get(id);
    if (!canvas || !kept) return false;
    if (what.kind === 'mask') {
      const look = this.answers.get(what.look ?? -1);
      const paint = (view: EdgeView) => {
        const mask = kept.mask(what, size, view, look);
        // What hides shows where that is what is covered.
        const turned = what.as === 'cover' && what.of === 'shown';
        const data = turned ? new Uint8ClampedArray(mask.length) : mask;
        if (turned) {
          for (let i = 0; i < data.length; i++) data[i] = 255 - mask[i];
        }
        return paintSeen({ data }, what.as, channelsOf(color), what.strength);
      };
      const small = canvases[2];
      if (small && under && !showsAll(size, view)) {
        put(small, paint(wholeView(size, under)), under);
      }
      put(canvas, paint(view), view);
      afterFrame(shown);
      return true;
    }
    if (what.kind === 'focus') {
      if (!depth) throw new Error('A depth is shown in colors of its own.');
      kept.look(canvas, what, size, view, depth);
      afterFrame(shown);
      return true;
    }
    const { width, height } = view;
    const seen =
      what.kind === 'spread'
        ? kept.rub().seen(what, this.maskOf(what.under), view)
        : kept.seen(what, size, view);
    const paint = paintOf(seen, view, channelsOf(color), reach);
    put(canvas, paint, { width, height });
    // On the canvas that shows it is seen with the next frame: nothing changes over.
    if (over) shown();
    else afterFrame(shown);
    return true;
  }
}
