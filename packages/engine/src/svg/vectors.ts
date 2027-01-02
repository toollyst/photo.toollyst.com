import { svgBlend } from '../core/color/blend-modes';
import {
  type Fill,
  type GradientStop,
  paintStops,
} from '../core/paint/paint-geometry';
import { MITER_LIMIT } from '../core/path/stroke-style';
import { pathExtent, tracePath } from '../core/path/vector-path';
import { placementSvg } from '../core/place/placement';
import type { Rect, Size } from '../core/types';
import { PathRecorder } from '../layers/shape/to-path';
import {
  blendsMarks,
  markRuns,
  strokeReach,
  type VectorDrawing,
  type VectorMark,
  type VectorMix,
  type VectorShadow,
  type VectorStroke,
} from '../layers/vector';
import {
  type DrawnClip,
  type DrawnPart,
  type LayerDrawing,
  layerDrawing,
} from '../vector/drawing';
import { SvgPathWriter } from './path-writer';

/*
 * The SVG writer of vector artwork: what a layer draws (its kind's
 * `vector`, see `layers/vector.ts`) as SVG markup that looks as the
 * renderer draws it: the same outlines (traced through the same calls),
 * gradients, outline widths and dashes, turned with its box.
 */

const n = (value: number) => Number(value.toFixed(2));

const quoted = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Attributes in order, leaving out the ones without a value. */
const attrs = (values: Record<string, string | number | null | undefined>) =>
  Object.entries(values)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => ` ${key}="${quoted(String(value))}"`)
    .join('');

/** Gives each gradient an id of its own within one document. */
export type SvgIds = { next: (prefix: string) => string };

export const svgIds = (): SvgIds => {
  let count = 0;
  return { next: (prefix) => `${prefix}${++count}` };
};

type Paint = { attrs: string; defs: string };

const NONE: Paint = { attrs: ' fill="none"', defs: '' };

/** A gradient's colors as SVG stops (`paintStops`). */
const stopsMarkup = (stops: readonly GradientStop[]) =>
  paintStops(stops)
    .map(
      (stop) =>
        `<stop${attrs({
          offset: Number(stop.at.toFixed(4)),
          'stop-color': stop.color,
          'stop-opacity': stop.alpha < 1 ? stop.alpha : null,
        })}/>`,
    )
    .join('');

/**
 * A fill (`fillOf`) as SVG paint, as the canvas fills it (`fillWith`): the
 * `fill` attribute, or `stroke` for an outline's gradient.
 */
function paintOf(fill: Fill, ids: SvgIds, attr = 'fill'): Paint {
  if (fill.type === 'none') return NONE;
  // A pattern fill goes in as a picture (its layer is no vector); its color stands in.
  if (fill.type === 'color' || fill.type === 'pattern')
    return { attrs: attrs({ [attr]: fill.color }), defs: '' };
  // A freeform gradient too: its first color stands in.
  if (fill.type === 'freeform')
    return {
      attrs: attrs({ [attr]: fill.points[0]?.color ?? 'none' }),
      defs: '',
    };
  const id = ids.next('gradient');
  const stops = stopsMarkup(fill.stops);
  if (fill.type === 'radial') {
    const middle =
      fill.cx || fill.cy
        ? `translate(${n(fill.cx ?? 0)} ${n(fill.cy ?? 0)}) `
        : '';
    return {
      attrs: attrs({ [attr]: `url(#${id})` }),
      defs: `<radialGradient${attrs({
        id,
        gradientUnits: 'userSpaceOnUse',
        cx: 0,
        cy: 0,
        r: 1,
        ...(fill.fx || fill.fy
          ? { fx: n(fill.fx ?? 0), fy: n(fill.fy ?? 0) }
          : {}),
        gradientTransform: `${middle}scale(${n(fill.rx)} ${n(fill.ry)})`,
      })}>${stops}</radialGradient>`,
    };
  }
  // One round a middle or in squares goes in as a picture too.
  if (fill.type !== 'linear')
    return {
      attrs: attrs({ [attr]: fill.stops[0]?.color ?? 'none' }),
      defs: '',
    };
  return {
    attrs: attrs({ [attr]: `url(#${id})` }),
    defs: `<linearGradient${attrs({
      id,
      gradientUnits: 'userSpaceOnUse',
      x1: n(fill.x1),
      y1: n(fill.y1),
      x2: n(fill.x2),
      y2: n(fill.y2),
    })}>${stops}</linearGradient>`,
  };
}

/**
 * An outline `width` wide (its own unless given), as the canvas strokes it,
 * in its color or `paint` (its gradient's).
 */
const strokeAttrs = (stroke: VectorStroke, width = stroke.width, paint = '') =>
  (paint || attrs({ stroke: stroke.color })) +
  attrs({
    'stroke-width': n(width),
    'stroke-linejoin': stroke.join,
    // SVG's own limit is 4: the canvas's is said.
    'stroke-miterlimit':
      stroke.join === 'miter' ? (stroke.miterLimit ?? MITER_LIMIT) : null,
    'stroke-linecap': stroke.cap,
    // A dot's near-zero dash would round to none.
    'stroke-dasharray':
      stroke.dashes?.map((v) => (v < 0.01 ? v : n(v))).join(' ') ?? null,
  });

/**
 * A stroke inside or outside its mark (`d`, filled by `rule`): twice as
 * wide, clipped to the fill, or masked by all but the fill.
 */
function alignedStroke(
  mark: VectorMark,
  stroke: VectorStroke,
  d: string,
  ids: SvgIds,
  paint = '',
) {
  const rule = mark.fillRule ?? 'nonzero';
  const wide = strokeAttrs(stroke, stroke.width * 2, paint);
  if (stroke.align === 'inside') {
    const id = ids.next('clip');
    return {
      defs: `<clipPath${attrs({ id, clipPathUnits: 'userSpaceOnUse' })}><path${attrs({ d, 'clip-rule': rule })}/></clipPath>`,
      body: `<path d="${d}" fill="none"${wide}${attrs({ 'clip-path': `url(#${id})` })}/>`,
    };
  }
  const recorder = new PathRecorder();
  mark.trace(recorder);
  const extent = pathExtent(recorder.subpaths);
  const reach = strokeReach(stroke);
  const area = {
    x: n(extent.x - reach),
    y: n(extent.y - reach),
    width: n(extent.width + reach * 2),
    height: n(extent.height + reach * 2),
  };
  const id = ids.next('mask');
  return {
    defs: `<mask${attrs({ id, maskUnits: 'userSpaceOnUse', ...area })}><rect${attrs({ ...area, fill: 'white' })}/><path${attrs({ d, fill: 'black', 'fill-rule': rule })}/></mask>`,
    body: `<path d="${d}" fill="none"${wide}${attrs({ mask: `url(#${id})` })}/>`,
  };
}

/** A canvas shadow as a filter: blurred by half its blur as a deviation. */
const shadowFilter = (id: string, shadow: VectorShadow) =>
  `<filter${attrs({
    id,
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%',
  })}><feDropShadow${attrs({
    dx: n(shadow.offsetX),
    dy: n(shadow.offsetY),
    stdDeviation: n(shadow.blur / 2),
    'flood-color': shadow.color,
    'flood-opacity': shadow.alpha,
  })}/></filter>`;

/** One mark as a path, with the gradient its fill needs; inside its clip. */
function markMarkup(
  mark: VectorMark,
  ids: SvgIds,
): { defs: string; body: string } {
  if (mark.clip) {
    const { clip, ...rest } = mark;
    const outline = new SvgPathWriter();
    clip(outline);
    const id = ids.next('clip');
    const made = markMarkup(rest, ids);
    return {
      defs: `${made.defs}<clipPath${attrs({ id, clipPathUnits: 'userSpaceOnUse' })}><path${attrs({ d: outline.d, 'clip-rule': 'evenodd' })}/></clipPath>`,
      body: `<g${attrs({ 'clip-path': `url(#${id})` })}>${made.body}</g>`,
    };
  }
  const writer = new SvgPathWriter();
  mark.trace(writer);
  const fill = paintOf(mark.fill, ids);
  const rule = attrs({
    'fill-rule': fill === NONE ? null : mark.fillRule,
  });
  const graded = mark.stroke?.gradient
    ? paintOf(mark.stroke.gradient, ids, 'stroke')
    : null;
  if (mark.stroke?.align) {
    const aligned = alignedStroke(
      mark,
      mark.stroke,
      writer.d,
      ids,
      graded?.attrs,
    );
    return {
      defs: fill.defs + (graded?.defs ?? '') + aligned.defs,
      body: `${fill === NONE ? '' : `<path d="${writer.d}"${fill.attrs}${rule}/>`}${aligned.body}`,
    };
  }
  const stroke = mark.stroke
    ? strokeAttrs(mark.stroke, mark.stroke.width, graded?.attrs)
    : '';
  return {
    defs: fill.defs + (graded?.defs ?? ''),
    body: `<path d="${writer.d}"${fill.attrs}${rule}${stroke}/>`,
  };
}

/**
 * Marks laid on as one (an appearance entry's): a group moved, at the
 * mix's opacity, blending with the marks under it.
 */
const mixedMarkup = (mix: VectorMix, body: string) =>
  `<g${attrs({
    transform: mix.dx || mix.dy ? `translate(${n(mix.dx)} ${n(mix.dy)})` : null,
    opacity: mix.opacity < 1 ? n(mix.opacity) : null,
    style:
      mix.blend === 'source-over'
        ? null
        : `mix-blend-mode:${svgBlend(mix.blend)}`,
  })}>${body}</g>`;

/**
 * A drawing as SVG at `opacity` (0–100): a group with its opacity around
 * the marks, turned with its box. A mark with a shadow is wrapped in its
 * filter outside the turn, so the shadow falls straight down.
 */
function drawingMarkup(
  { place, marks }: VectorDrawing,
  opacity: number,
  ids: SvgIds,
) {
  const transform = place
    ? placementSvg(place.placement, place.cx, place.cy, n)
    : null;
  const defs: string[] = [];
  const drawn = markRuns(marks).flatMap(({ mix, marks: run }) => {
    const made = run.map((mark) => markMarkup(mark, ids));
    for (const each of made) if (each.defs) defs.push(each.defs);
    if (mix) {
      const body = made.map((each) => each.body).join('');
      return [{ body: mixedMarkup(mix, body), filter: null }];
    }
    return run.map((mark, index) => {
      const { body } = made[index];
      if (!mark.shadow) return { body, filter: null };
      const id = ids.next('shadow');
      defs.push(shadowFilter(id, mark.shadow));
      return { body, filter: id };
    });
  });
  const shadowed = drawn.some((mark) => mark.filter);
  const turned = (inner: string) =>
    transform ? `<g${attrs({ transform })}>${inner}</g>` : inner;
  let body = '';
  if (!shadowed) body = drawn.map((mark) => mark.body).join('');
  else {
    // Runs of marks without a shadow share one turned group.
    let run: string[] = [];
    const flush = () => {
      if (run.length) body += turned(run.join(''));
      run = [];
    };
    for (const mark of drawn) {
      if (!mark.filter) {
        run.push(mark.body);
        continue;
      }
      flush();
      body += `<g${attrs({ filter: `url(#${mark.filter})` })}>${turned(mark.body)}</g>`;
    }
    flush();
  }
  const defsMarkup = defs.length ? `<defs>${defs.join('')}</defs>` : '';
  return `<g${attrs({
    transform: shadowed ? null : transform,
    opacity: opacity < 100 ? n(opacity / 100) : null,
    // Its marks blend among themselves, as the canvas draws a layer alone.
    style: blendsMarks(marks) ? 'isolation:isolate' : null,
  })}>${defsMarkup}${body}</g>`;
}

/**
 * A vector layer as SVG, in an image `image` pixels big: a group with its
 * opacity around what it draws. `null` when the layer is not vector
 * artwork, or mixes in a way SVG can't say (a blend mode, a mask); `loaded`
 * is what its kind loads to draw (text: its outlines, see `layerDrawing`).
 */
export function vectorMarkup(
  kind: string,
  raw: Record<string, unknown>,
  image: Size,
  ids: SvgIds,
  loaded?: unknown,
): string | null {
  const layer = layerDrawing(kind, raw, image, loaded);
  return layer ? layerMarkup(layer, ids, image) : null;
}

/** A layer's drawing as SVG, inside its own mask; nothing at no opacity. */
function layerMarkup(
  { opacity, drawing, clip }: LayerDrawing,
  ids: SvgIds,
  image: Size,
): string {
  if (opacity <= 0) return '';
  const body = drawingMarkup(drawing, opacity, ids);
  return clip ? clippedMarkup(clip, body, image, ids) : body;
}

/** Vector layers of one board, with the board's opacity (0–100). */
const groupMarkup = (opacity: number, parts: string[]) =>
  opacity <= 0 || !parts.join('')
    ? ''
    : `<g${attrs({ opacity: opacity < 100 ? n(opacity / 100) : null })}>${parts.join('')}</g>`;

/**
 * Markup shown only inside `clip` (`vectorPlan`'s VectorClip): a vector
 * mask as a clip path; a clip by layers as a mask of what they draw, its
 * color made white so the mask is their alpha, as the canvas clips by it.
 */
export function clippedMarkup(
  clip: DrawnClip,
  body: string,
  image: Size,
  ids: SvgIds,
): string {
  if (!body) return '';
  if (clip.type === 'path') {
    const id = ids.next('clip');
    const writer = new SvgPathWriter();
    tracePath(writer, clip.path, (point) => ({
      x: point.x * image.width,
      y: point.y * image.height,
    }));
    return `<defs><clipPath${attrs({ id, clipPathUnits: 'userSpaceOnUse' })}><path${attrs({ d: writer.d, 'clip-rule': 'nonzero' })}/></clipPath></defs><g${attrs({ 'clip-path': `url(#${id})` })}>${body}</g>`;
  }
  const shape = groupMarkup(
    clip.opacity,
    clip.layers.map((layer) => layerMarkup(layer, ids, image)),
  );
  const id = ids.next('mask');
  const white = ids.next('white');
  const area = {
    x: 0,
    y: 0,
    width: image.width,
    height: image.height,
  };
  return `<defs><filter${attrs({ id: white, filterUnits: 'userSpaceOnUse', ...area })}><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter><mask${attrs({ id, maskUnits: 'userSpaceOnUse', ...area })}><g${attrs({ filter: `url(#${white})` })}>${shape}</g></mask></defs><g${attrs({ mask: `url(#${id})` })}>${body}</g>`;
}

/** A vector part (`drawPart`) as SVG: its layers, its board, its mask. */
export function partMarkup(part: DrawnPart, image: Size, ids: SvgIds) {
  const marks = part.layers.map((layer) => layerMarkup(layer, ids, image));
  const body =
    part.board === null ? (marks[0] ?? '') : groupMarkup(part.board, marks);
  return part.clip ? clippedMarkup(part.clip, body, image, ids) : body;
}

/** A picture placed at x, y (pixels), as base64 data. */
export function imageMarkup(
  data: { type: string; base64: string },
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return `<image${attrs({ x, y, width, height, preserveAspectRatio: 'none' })} xlink:href="data:${data.type};base64,${data.base64}"/>`;
}

/** A plain color under everything, for a picture all of one color. */
export const colorMarkup = (image: Size, color: string, alpha: number) =>
  `<rect${attrs({
    width: image.width,
    height: image.height,
    fill: color,
    'fill-opacity': alpha < 1 ? n(alpha) : null,
  })}/>`;

/**
 * A whole SVG file of a picture `image` pixels big, its parts from the
 * bottom up, showing `page` of it (in pixels; all of it when left out),
 * as one artboard of a design.
 */
export function svgDocument(
  image: Size,
  parts: string[],
  page: Rect = { x: 0, y: 0, ...image },
) {
  const drawn = parts.filter(Boolean);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${attrs(
      {
        width: page.width,
        height: page.height,
        viewBox: `0 0 ${page.width} ${page.height}`,
      },
    )}>`,
    ...(page.x || page.y
      ? [`<g transform="translate(${-page.x} ${-page.y})">`, ...drawn, '</g>']
      : drawn),
    '</svg>',
    '',
  ].join('\n');
}
