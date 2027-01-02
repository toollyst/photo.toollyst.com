import type { SpotInks } from '../color/spots';
import { pdfBlend } from '../core/color/blend-modes';
import { alphaOf } from '../core/paint/gradient-mix';
import { type Fill, paintStops } from '../core/paint/paint-geometry';
import { MITER_LIMIT } from '../core/path/stroke-style';
import { tracePath } from '../core/path/vector-path';
import { placementLinear } from '../core/place/placement';
import type { Rect, Size } from '../core/types';
import {
  blendsMarks,
  markRuns,
  strokeReach,
  type VectorDrawing,
  type VectorMark,
  type VectorMix,
  type VectorStroke,
} from '../layers/vector';
import {
  PdfFile,
  PdfResources,
  type PdfX,
  pdfCatalog,
  pdfNumber,
  pdfRgb,
  photoPageScale,
} from '../render/export/pdf-file';

import type { DrawnClip, DrawnPart, LayerDrawing } from '../vector/drawing';
import { PdfPathWriter } from './path-writer';

/*
 * The PDF writer of vector artwork: what a layer draws (its kind's
 * `vector`, see `layers/vector.ts`) as PDF content that looks as the
 * renderer draws it, as SVG does (`svg/vectors.ts`): the same outlines
 * (traced through the same calls), fills (`core/paint/paint-geometry.ts`: colors,
 * linear and radial gradients as shadings, a see-through end through a
 * soft mask), outline widths, dashes, joins and caps, turned with its box;
 * a layer's or a board's opacity as a transparency group, a vector mask as
 * a clipping path, and a clip by layers as a soft mask of their alpha.
 * Content is written in picture pixels, y down: the page turns it once.
 * Plain strings and bytes; the worker adds the pictures
 * (`render/export/vector-pdf.ts`).
 */

const n = (value: number) => pdfNumber(value);
/** Colors, and the turn of a box, need finer steps than positions. */
const fine = (value: number) => pdfNumber(value, 4);

const drawsWithShadow = ({ drawing }: LayerDrawing) =>
  drawing.marks.some((mark) => mark.shadow);

/**
 * Whether PDF writes a drawn part as vectors. PDF can't blur, so a part
 * with a shadow (text's) goes in as a picture instead.
 */
export function pdfWrites(part: DrawnPart): boolean {
  const clipping = (clip: DrawnClip | undefined) =>
    clip?.type === 'layers' ? clip.layers : [];
  return ![
    ...part.layers,
    ...clipping(part.clip),
    ...part.layers.flatMap((layer) => clipping(layer.clip)),
  ].some(drawsWithShadow);
}

const JOINS = { miter: 0, round: 1, bevel: 2 } as const;
const CAPS = { round: 1, square: 2 } as const;

/**
 * An outline's width (its own unless given), dashes, join, cap and color,
 * as the canvas strokes it.
 */
function strokeState(
  resources: PdfResources,
  stroke: VectorStroke,
  width = stroke.width,
): string | null {
  const color = resources.color(stroke.color, true);
  if (!color) return null;
  // A dot's near-zero dash would round to none.
  const dashes = (stroke.dashes ?? [])
    .map((value) => (value < 0.01 ? String(value) : n(value)))
    .join(' ');
  const limit =
    stroke.join === 'miter' ? ` ${n(stroke.miterLimit ?? MITER_LIMIT)} M` : '';
  return `${n(width)} w ${JOINS[stroke.join ?? 'miter']} j${limit} ${stroke.cap ? CAPS[stroke.cap] : 0} J [${dashes}] 0 d ${color}`;
}

type Gradient = Extract<Fill, { type: 'linear' | 'radial' }>;

type PaintStop = ReturnType<typeof paintStops>[number];

/**
 * A gradient's colors (`paintStops`) as a PDF function of 0–1, each stop's
 * `value` (its color, or how much shows) mixed evenly to the next: one
 * exponential function for two, stitched together for more. A color that
 * changes at once (two stops at one place) starts a new piece there.
 */
function stopsFunction(
  stops: readonly PaintStop[],
  value: (stop: PaintStop) => string,
): string {
  const piece = (from: PaintStop, to: PaintStop) =>
    `<< /FunctionType 2 /Domain [0 1] /C0 [${value(from)}] /C1 [${value(to)}] /N 1 >>`;
  const pieces = stops
    .slice(1)
    .map((to, index) => ({ from: stops[index], to }))
    .filter(({ from, to }) => to.at > from.at);
  if (pieces.length <= 1) {
    const only = pieces[0] ?? { from: stops[0], to: stops[stops.length - 1] };
    return piece(only.from, only.to);
  }
  const bounds = pieces.slice(1).map(({ from }) => fine(from.at));
  return `<< /FunctionType 3 /Domain [0 1] /Functions [${pieces
    .map(({ from, to }) => piece(from, to))
    .join(' ')}] /Bounds [${bounds.join(' ')}] /Encode [${pieces
    .map(() => '0 1')
    .join(' ')}] >>`;
}

type Bounds = { left: number; top: number; right: number; bottom: number };

/**
 * Vector content for one PDF file: every picture, group, shading and
 * graphics state goes in its objects, named in one resources dictionary
 * shared by the page and its forms.
 */
export class PdfVectors {
  readonly file: PdfFile;
  readonly resources: PdfResources;
  private readonly states = new Map<string, string>();

  /** With `pdfx`, a PDF/X-4 file for that press; pages at `ppi` when given; `inks` of their own on their plates. */
  constructor(
    pdfx?: PdfX,
    private readonly ppi?: number,
    inks?: SpotInks,
  ) {
    this.file = new PdfFile(pdfx);
    this.resources = new PdfResources(this.file, inks);
  }

  /** A graphics state, by its entries, named once. */
  private state(entries: string): string {
    let name = this.states.get(entries);
    if (!name) {
      const id = this.file.add(`/Type /ExtGState ${entries}`);
      name = this.resources.name('ExtGState', id);
      this.states.set(entries, name);
    }
    return name;
  }

  /** Paints fills and outlines at `alpha` (0–1). */
  private alpha(alpha: number) {
    const a = pdfNumber(alpha, 3);
    return this.state(`/ca ${a} /CA ${a}`);
  }

  /** A form XObject of `content` in `bounds`, as a transparency group. */
  private form(content: string, bounds: Bounds, group = ''): number {
    const box = [bounds.left, bounds.top, bounds.right, bounds.bottom]
      .map(n)
      .join(' ');
    return this.file.add(
      `/Type /XObject /Subtype /Form /BBox [${box}] /Group << /S /Transparency${group} >> /Resources ${this.resources.id} 0 R`,
      PdfFile.content(content),
    );
  }

  /** A soft mask from what `content` draws in `bounds` (`/Alpha` or `/Luminosity`). */
  private softMask(
    content: string,
    bounds: Bounds,
    kind: 'Alpha' | 'Luminosity',
  ) {
    const form = this.form(
      content,
      bounds,
      kind === 'Luminosity' ? ' /CS /DeviceGray' : '',
    );
    return this.state(`/SMask << /Type /Mask /S /${kind} /G ${form} 0 R >>`);
  }

  /**
   * `content` (picture pixels) drawn as one, at `opacity` (0–100): what
   * overlaps inside it mixes first, as SVG's group opacity does.
   */
  group(
    content: string,
    opacity: number,
    image: Size,
    isolated = false,
  ): string {
    if (!content || opacity <= 0) return '';
    if (opacity >= 100 && !isolated) return content;
    const form = this.form(
      content,
      pageBounds(image),
      isolated ? ' /I true' : '',
    );
    const name = this.resources.name('XObject', form);
    const state = opacity < 100 ? `${this.alpha(opacity / 100)} gs ` : '';
    return `q ${state}${name} Do Q`;
  }

  /** The ink a gradient goes along, when all its colors are of one, or paper (white); how much of it each is. */
  private inkOfStops(stops: readonly PaintStop[]) {
    const marks = stops.map(({ color }) => this.resources.markOf(color));
    const first = marks.find((mark) => mark);
    const isOne =
      first &&
      stops.every(({ color }, i) =>
        marks[i] ? marks[i].ink === first.ink : color === '#ffffff',
      );
    return isOne
      ? {
          space: this.resources.inkSpace(first.ink),
          tint: (color: string) => this.resources.markOf(color)?.tint ?? 0,
        }
      : null;
  }

  /** A gradient shading, in colors or (`gray`) in how much shows. */
  private shading(fill: Gradient, gray: boolean) {
    const stops = paintStops(fill.stops);
    const ink = gray ? null : this.inkOfStops(stops);
    const colors = stopsFunction(stops, (stop) =>
      gray
        ? String(stop.alpha)
        : ink
          ? pdfNumber(ink.tint(stop.color), 4)
          : (pdfRgb(stop.color) ?? '0 0 0'),
    );
    const coords =
      fill.type === 'linear'
        ? `2 /Coords [${[fill.x1, fill.y1, fill.x2, fill.y2].map(n).join(' ')}]`
        : // A circle of radius 1, stretched to the ellipse (`stretch`),
          // from its focal point.
          `3 /Coords [${fine(fill.fx ?? 0)} ${fine(fill.fy ?? 0)} 0 0 0 1]`;
    const id = this.file.add(
      `/ShadingType ${coords} /ColorSpace ${gray ? '/DeviceGray' : ink ? `${ink.space} 0 R` : this.file.rgbSpace()} /Function ${colors} /Extend [true true]`,
    );
    return this.resources.name('Shading', id);
  }

  /**
   * A gradient filling `path` (traced already): the path clips, the shading
   * paints, and a see-through stop fades it through a soft mask of a gray
   * shading the same shape.
   */
  private gradient(
    fill: Gradient,
    path: string,
    bounds: Bounds,
    evenOdd: boolean,
  ) {
    const stretch =
      fill.type === 'radial'
        ? `${fine(Math.max(fill.rx, 0.01))} 0 0 ${fine(Math.max(fill.ry, 0.01))} ${n(fill.cx ?? 0)} ${n(fill.cy ?? 0)} cm `
        : '';
    const fades = paintStops(fill.stops).some((stop) => stop.alpha < 1);
    const mask = fades
      ? `${this.softMask(`${stretch}${this.shading(fill, true)} sh`, bounds, 'Luminosity')} gs `
      : '';
    return `q\n${path}\n${evenOdd ? 'W*' : 'W'} n ${mask}${stretch}${this.shading(fill, false)} sh Q`;
  }

  /** One mark: its path filled, then outlined. */
  mark(mark: VectorMark): string {
    if (mark.clip) {
      const { clip, ...rest } = mark;
      const outline = new PdfPathWriter();
      clip(outline);
      const body = this.mark(rest);
      return body ? `q\n${outline.ops}\nW* n\n${body}\nQ` : '';
    }
    const writer = new PdfPathWriter();
    mark.trace(writer);
    const { bounds } = writer;
    if (!bounds) return '';
    const path = writer.ops;
    const evenOdd = mark.fillRule === 'evenodd';
    const graded = mark.stroke?.gradient ? mark.stroke : null;
    const plain = graded ? null : mark.stroke;
    const aligned = plain?.align ? plain : null;
    const stroke =
      plain && !aligned ? strokeState(this.resources, plain) : null;
    const { fill } = mark;
    const color =
      fill.type === 'color' ? this.resources.color(fill.color) : null;
    const out: string[] = [];
    if (color) {
      // Filled, then outlined over it, in one go.
      const paint = stroke ? (evenOdd ? 'B*' : 'B') : evenOdd ? 'f*' : 'f';
      const a = fill.type === 'color' ? alphaOf(fill.color) : 1;
      const state = a < 1 ? `${this.alpha(a)} gs ` : '';
      // Seen through, its outline is drawn by itself, whole.
      if (state && stroke) {
        out.push(`q ${state}${color}\n${path}\n${evenOdd ? 'f*' : 'f'} Q`);
        out.push(`q ${stroke}\n${path}\nS Q`);
      } else
        out.push(
          `q ${state}${color}${stroke ? ` ${stroke}` : ''}\n${path}\n${paint} Q`,
        );
    } else {
      if (fill.type === 'linear' || fill.type === 'radial') {
        out.push(this.gradient(fill, path, bounds, evenOdd));
      }
      if (stroke) out.push(`q ${stroke}\n${path}\nS Q`);
    }
    if (aligned) out.push(this.alignedStroke(aligned, path, bounds, evenOdd));
    if (graded) out.push(this.gradientStroke(graded, path, bounds, evenOdd));
    return out.join('\n');
  }

  /** How a stroke draws, by itself: over the edge, or inside or outside it. */
  private strokeOnly(
    stroke: VectorStroke,
    path: string,
    bounds: Bounds,
    evenOdd: boolean,
  ) {
    if (stroke.align) return this.alignedStroke(stroke, path, bounds, evenOdd);
    const state = strokeState(this.resources, stroke);
    return state ? `q ${state}\n${path}\nS Q` : '';
  }

  /**
   * A stroke painted with its gradient (traced already): the gradient over
   * all it may reach, shown through a soft mask of the stroke drawn solid.
   * The gradient goes in a group of its own, so a fade's own soft mask
   * (`gradient`) works inside it.
   */
  private gradientStroke(
    stroke: VectorStroke,
    path: string,
    bounds: Bounds,
    evenOdd: boolean,
  ) {
    const gradient = stroke.gradient;
    if (!gradient) return '';
    const solid = { ...stroke, color: '#000000', gradient: undefined };
    const grown = grow(bounds, strokeReach(stroke));
    const mask = this.softMask(
      this.strokeOnly(solid, path, bounds, evenOdd),
      grown,
      'Alpha',
    );
    const painted = this.form(
      this.gradient(gradient, rectOps(grown), grown, false),
      grown,
    );
    return `q ${mask} gs ${this.resources.name('XObject', painted)} Do Q`;
  }

  /**
   * Marks laid on as one (an appearance entry's): moved, and at the mix's
   * opacity and blend mode as a group of their own, so what overlaps
   * inside it mixes first.
   */
  private mixed(mix: VectorMix, marks: readonly VectorMark[]): string {
    const body = marks
      .map((mark) => this.mark(mark))
      .filter(Boolean)
      .join('\n');
    if (!body) return '';
    const move =
      mix.dx || mix.dy ? `1 0 0 1 ${n(mix.dx)} ${n(mix.dy)} cm ` : '';
    if (mix.opacity >= 1 && mix.blend === 'source-over') {
      return `q ${move}\n${body}\nQ`;
    }
    const all = marks
      .map((mark) => {
        const writer = new PdfPathWriter();
        mark.trace(writer);
        const reach = mark.stroke ? strokeReach(mark.stroke) : 0;
        return writer.bounds ? grow(writer.bounds, reach + 1) : null;
      })
      .filter((each): each is Bounds => each !== null);
    if (!all.length) return '';
    const bounds = {
      left: Math.min(...all.map((each) => each.left)),
      top: Math.min(...all.map((each) => each.top)),
      right: Math.max(...all.map((each) => each.right)),
      bottom: Math.max(...all.map((each) => each.bottom)),
    };
    const a = pdfNumber(mix.opacity, 3);
    const state = this.state(`/ca ${a} /CA ${a} /BM /${pdfBlend(mix.blend)}`);
    const form = this.resources.name('XObject', this.form(body, bounds));
    return `q ${move}${state} gs ${form} Do Q`;
  }

  /**
   * A stroke inside or outside its path (traced already): twice as wide,
   * clipped to the fill, or through a soft mask of all but the fill.
   */
  private alignedStroke(
    stroke: VectorStroke,
    path: string,
    bounds: Bounds,
    evenOdd: boolean,
  ) {
    const wide = strokeState(this.resources, stroke, stroke.width * 2);
    if (!wide) return '';
    if (stroke.align === 'inside') {
      return `q\n${path}\n${evenOdd ? 'W*' : 'W'} n ${wide}\n${path}\nS Q`;
    }
    const reach = strokeReach(stroke);
    const grown = {
      left: bounds.left - reach,
      top: bounds.top - reach,
      right: bounds.right + reach,
      bottom: bounds.bottom + reach,
    };
    const all = [
      grown.left,
      grown.top,
      grown.right - grown.left,
      grown.bottom - grown.top,
    ]
      .map(n)
      .join(' ');
    const mask = this.softMask(
      `1 g ${all} re f 0 g\n${path}\n${evenOdd ? 'f*' : 'f'}`,
      grown,
      'Luminosity',
    );
    return `q ${mask} gs ${wide}\n${path}\nS Q`;
  }

  /** A drawing's marks, in its box: mirrored, slanted and turned with it. */
  drawing({ place, marks }: VectorDrawing): string {
    const body = markRuns(marks)
      .flatMap(({ mix, marks: run }) =>
        mix ? [this.mixed(mix, run)] : run.map((mark) => this.mark(mark)),
      )
      .filter(Boolean)
      .join('\n');
    if (!body || !place) return body;
    const [a, b, c, d] = placementLinear(place.placement).map(fine);
    return `q ${a} ${b} ${c} ${d} ${n(place.cx)} ${n(place.cy)} cm\n${body}\nQ`;
  }

  /** A layer's drawing at its opacity; nothing at none. */
  layer({ opacity, drawing, clip }: LayerDrawing, image: Size): string {
    if (opacity <= 0) return '';
    // Its marks blend among themselves, as the canvas draws a layer alone.
    const body = this.group(
      this.drawing(drawing),
      opacity,
      image,
      blendsMarks(drawing.marks),
    );
    return clip ? this.clipped(clip, body, image) : body;
  }

  /** Content shown only inside `clip` (`vectorPlan`'s VectorClip). */
  clipped(clip: DrawnClip, body: string, image: Size) {
    if (!body) return '';
    if (clip.type === 'path') {
      const writer = new PdfPathWriter();
      tracePath(writer, clip.path, (point) => ({
        x: point.x * image.width,
        y: point.y * image.height,
      }));
      return `q\n${writer.ops}\nW n\n${body}\nQ`;
    }
    // The clipping layers' alpha (their opacity and all) as a soft mask.
    const shape = this.group(
      clip.layers.map((layer) => this.layer(layer, image)).join('\n'),
      clip.opacity,
      image,
    );
    const mask = this.softMask(shape, pageBounds(image), 'Alpha');
    return `q ${mask} gs\n${body}\nQ`;
  }

  /** A vector part (`drawPart`): its layers, its board, its mask. */
  part(part: DrawnPart, image: Size): string {
    const layers = part.layers
      .map((layer) => this.layer(layer, image))
      .filter(Boolean);
    const body =
      part.board === null
        ? (layers[0] ?? '')
        : this.group(layers.join('\n'), part.board, image);
    return part.clip ? this.clipped(part.clip, body, image) : body;
  }

  /** An image XObject (`pdfImage`) over a box of picture pixels. */
  picture(
    imageId: number,
    box: { x: number; y: number; width: number; height: number },
  ) {
    const name = this.resources.name('XObject', imageId);
    // An image fills the unit square from its last row up: flipped back.
    return `q ${n(box.width)} 0 0 ${n(-box.height)} ${n(box.x)} ${n(box.y + box.height)} cm ${name} Do Q`;
  }

  /**
   * A picture that only adds to what is under it (an image in an ink's
   * space, or one white where it adds nothing): multiplied, so where it has
   * none of it, and on the other plates, what is there stays.
   */
  ink(imageId: number, box: Parameters<PdfVectors['picture']>[1]) {
    return `q ${this.state('/BM /Multiply')} gs ${this.picture(imageId, box)} Q`;
  }

  /** A plain color over the whole picture, at `alpha` (0–1). */
  color(image: Size, rgb: string, alpha: number) {
    if (alpha <= 0) return '';
    const state = alpha < 1 ? ` ${this.alpha(alpha)} gs` : '';
    return `q ${this.resources.paint(rgb)}${state} 0 0 ${image.width} ${image.height} re f Q`;
  }

  /**
   * The file: a page per rect of `pages` (pixels of the picture: the
   * design's artboards, or the whole picture), each the size of its rect
   * (as the `pdf` output's "Same as photo" page), showing the contents
   * from the bottom up. More pages than one draw the contents once, as a
   * form each page shows its part of.
   */
  page(
    image: Size,
    contents: string[],
    pages: readonly Rect[] = [{ x: 0, y: 0, ...image }],
  ): Blob {
    const drawn = contents.filter(Boolean).join('\n');
    const whole =
      pages.length === 1 &&
      pages[0].x === 0 &&
      pages[0].y === 0 &&
      pages[0].width === image.width &&
      pages[0].height === image.height;
    const shown = whole
      ? drawn
      : `${this.resources.name('XObject', this.form(drawn, pageBounds(image)))} Do`;
    const pagesId = this.file.reserve();
    const pageIds = pages.map((rect) => {
      const scale = photoPageScale(
        rect.width,
        rect.height,
        this.ppi,
        !!this.file.pdfx,
      );
      // A page past 200 inches counts in a larger unit, so it keeps its size.
      const { unit, entry } = this.file.pageSpace(
        rect.width * scale,
        rect.height * scale,
      );
      const each = scale / unit;
      const width = rect.width * each;
      const height = rect.height * each;
      // Picture pixels, y down, onto the page's units, y up, with the
      // rect's top left at the page's.
      const move =
        rect.x || rect.y ? ` 1 0 0 1 ${n(-rect.x)} ${n(-rect.y)} cm` : '';
      const content = `q ${fine(each)} 0 0 ${fine(-each)} 0 ${n(height)} cm${move}\n${shown}\nQ`;
      const contentId = this.file.add('', PdfFile.content(content));
      return this.file.add(
        `/Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(width)} ${n(height)}]${entry}${this.file.pageBoxes(width, height, each)} /Group << /S /Transparency /CS ${this.file.rgbSpace()} >> /Resources ${this.resources.id} 0 R /Contents ${contentId} 0 R`,
      );
    });
    this.resources.write();
    return this.file.blob(pdfCatalog(this.file, pagesId, pageIds));
  }
}

/** Bounds `by` further out each way. */
const grow = (bounds: Bounds, by: number): Bounds => ({
  left: bounds.left - by,
  top: bounds.top - by,
  right: bounds.right + by,
  bottom: bounds.bottom + by,
});

/** A rectangle over bounds, as a path. */
const rectOps = (bounds: Bounds) =>
  `${[bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top].map(n).join(' ')} re`;

const pageBounds = (image: Size): Bounds => ({
  left: 0,
  top: 0,
  right: image.width,
  bottom: image.height,
});
