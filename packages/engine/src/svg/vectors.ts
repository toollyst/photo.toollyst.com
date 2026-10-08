import { placementBox } from '../core/geometry';
import { placementSvg } from '../core/placement';
import type { Size } from '../core/types';
import { type PathData, tracePath } from '../core/vector-path';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import type { path } from '../layers/path/spec';
import { traceShape } from '../layers/shape/geometry';
import type { shape } from '../layers/shape/spec';
import type { TextOutline } from '../layers/text/outline';
import { normalizeProps, type PropsOf } from '../schema';
import { SvgPathWriter } from './path-writer';

/*
 * A layer the canvas draws as vector artwork (a shape, a path, a color fill),
 * written as SVG markup that looks as the renderer draws it: the same
 * outline (traced through the same calls), gradient, outline width and
 * dashes, turned with its box.
 */

/** Layers SVG can keep as vectors. Others go in as pictures. */
export const VECTOR_KINDS: readonly string[] = ['shape', 'path', 'fill'];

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

/** A color, or `transparent`, as SVG paint. */
const solid = (color: string): Paint =>
  color === 'transparent' ? NONE : { attrs: attrs({ fill: color }), defs: '' };

const stop = (offset: number, color: string) =>
  `<stop${attrs({
    offset,
    'stop-color': color === 'transparent' ? '#000000' : color,
    'stop-opacity': color === 'transparent' ? 0 : null,
  })}/>`;

/** As `gradientFill` paints: across the box at `angle`, far enough to reach its corners. */
function gradient(
  w: number,
  h: number,
  angle: number,
  from: string,
  to: string,
  ids: SvgIds,
): Paint {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const reach = Math.abs((w / 2) * cos) + Math.abs((h / 2) * sin);
  const id = ids.next('gradient');
  return {
    attrs: attrs({ fill: `url(#${id})` }),
    defs: `<linearGradient${attrs({
      id,
      gradientUnits: 'userSpaceOnUse',
      x1: n(-reach * cos),
      y1: n(-reach * sin),
      x2: n(reach * cos),
      y2: n(reach * sin),
    })}>${stop(0, from)}${stop(1, to)}</linearGradient>`,
  };
}

/** An outline `width` wide, solid, dashed or dotted, as `dashes` sets it. */
function outline(
  color: string,
  width: number,
  dash: string,
  { join, cap }: { join?: string; cap?: string },
) {
  const dotted = dash === 'dotted';
  return attrs({
    stroke: color,
    'stroke-width': n(width),
    'stroke-linejoin': join,
    'stroke-linecap': dotted ? 'round' : cap,
    'stroke-dasharray':
      dash === 'dashed'
        ? `${n(width * 3)} ${n(width * 2)}`
        : dotted
          ? `0.001 ${n(width * 2)}`
          : null,
  });
}

function shapeMarkup(
  props: PropsOf<typeof shape.props>,
  image: Size,
  ids: SvgIds,
) {
  const box = placementBox(props.placement, image);
  const w = box.width;
  const h = box.height;
  const line = (props.strokeWidth / 100) * Math.min(image.width, image.height);
  const corner = (props.radius / 100) * Math.min(w, h);
  const writer = new SvgPathWriter();
  if (props.shape === 'line') {
    writer.moveTo(-w / 2, 0);
    writer.lineTo(w / 2, 0);
    const stroke = outline(props.stroke, Math.max(line, 1), props.dash, {
      cap: 'round',
    });
    return {
      transform: placementSvg(props.placement, box.cx, box.cy, n),
      defs: '',
      body: `<path d="${writer.d}" fill="none"${stroke}/>`,
    };
  }
  traceShape(writer, props, w, h, corner);
  const fill =
    props.fillStyle === 'gradient'
      ? gradient(w, h, props.fillAngle, props.fill, props.fillEnd, ids)
      : solid(props.fill);
  const stroke =
    line > 0 ? outline(props.stroke, line, props.dash, { join: 'round' }) : '';
  return {
    transform: placementSvg(props.placement, box.cx, box.cy, n),
    defs: fill.defs,
    body: `<path d="${writer.d}"${fill.attrs}${stroke}/>`,
  };
}

function pathMarkup(
  props: PropsOf<typeof path.props>,
  image: Size,
  ids: SvgIds,
) {
  const box = placementBox(props.placement, image);
  const w = box.width;
  const h = box.height;
  const line = (props.strokeWidth / 100) * Math.min(image.width, image.height);
  const writer = new SvgPathWriter();
  tracePath(writer, props.path, (point) => ({
    x: (point.x - 0.5) * w,
    y: (point.y - 0.5) * h,
  }));
  // Only closed shapes fill; an open line is drawn by its outline.
  const closed = props.path.some((subpath) => subpath.closed);
  const fill = !closed
    ? NONE
    : props.fillStyle === 'gradient'
      ? gradient(w, h, props.fillAngle, props.fill, props.fillEnd, ids)
      : solid(props.fill);
  const rule = attrs({
    'fill-rule':
      closed && fill !== NONE
        ? props.fillRule === 'nonzero'
          ? 'nonzero'
          : 'evenodd'
        : null,
  });
  const stroke =
    line > 0
      ? outline(props.stroke, line, props.dash, { join: 'round', cap: 'round' })
      : '';
  return {
    transform: placementSvg(props.placement, box.cx, box.cy, n),
    defs: fill.defs,
    body: `<path d="${writer.d}"${fill.attrs}${rule}${stroke}/>`,
  };
}

/** A text outline's stroke, as strokeText draws it: round joins. */
const textStroke = (color: string, width: number) =>
  attrs({
    stroke: color,
    'stroke-width': n(width),
    'stroke-linejoin': 'round',
  });

/**
 * Text as its letters' outlines (`outline`, from `textOutline`), drawn as
 * the worker draws it: the box behind, the outline under the letters (the
 * canvas strokes first, then fills over it), the letters, and their shadow
 * straight down whatever the turn, as a canvas shadow falls.
 */
function textMarkup(
  props: Record<string, unknown>,
  outline: TextOutline,
  ids: SvgIds,
) {
  const writer = new SvgPathWriter();
  tracePath(writer, outline.path, (point) => point);
  // Only turned: mirrored or slanted text is not outlined (`isOutlinable`).
  const transform = placementSvg(
    {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: (outline.angle * 180) / Math.PI,
    },
    outline.cx,
    outline.cy,
    n,
  );
  const under: string[] = [];
  if (outline.background) {
    const { x, y, width, height, radius } = outline.background;
    const box = new SvgPathWriter();
    box.roundRect(x, y, width, height, radius);
    under.push(`<path${attrs({ d: box.d, fill: String(props.background) })}/>`);
  }
  if (props.outline !== 'transparent') {
    under.push(
      `<path${attrs({ d: writer.d, fill: 'none' })}${textStroke(
        String(props.outline),
        (outline.px * Number(props.outlineWidth)) / 100,
      )}/>`,
    );
  }
  const letters = `<path${attrs({ d: writer.d, fill: String(props.color) })}/>`;
  if (props.shadow !== true) {
    return {
      transform,
      defs: '',
      body: [...under, letters].join(''),
    };
  }
  const id = ids.next('shadow');
  // A canvas shadow is blurred by half its blur as a standard deviation.
  const filter = `<filter${attrs({
    id,
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%',
  })}><feDropShadow${attrs({
    dx: 0,
    dy: n(outline.px * 0.06),
    stdDeviation: n(outline.px * 0.09),
    'flood-color': '#000000',
    'flood-opacity': 0.55,
  })}/></filter>`;
  const g = (inner: string) => `<g${attrs({ transform })}>${inner}</g>`;
  return {
    transform: null,
    defs: filter,
    body: `${under.length ? g(under.join('')) : ''}<g${attrs({ filter: `url(#${id})` })}>${g(letters)}</g>`,
  };
}

/**
 * A vector layer as SVG, in an image `image` pixels big: a group with its
 * opacity around what it draws. `null` when the layer is not one SVG keeps
 * as vectors, or mixes in a way SVG can't say (a blend mode, a mask). Text
 * comes as vectors given its outlines (`text`).
 */
export function vectorMarkup(
  kind: string,
  raw: Record<string, unknown>,
  image: Size,
  ids: SvgIds,
  text?: TextOutline,
): string | null {
  const spec = getLayerSpec(kind);
  if (!spec || !(VECTOR_KINDS.includes(kind) || (kind === 'text' && text))) {
    return null;
  }
  const props = normalizeProps(layerSchema(spec), raw) as Record<
    string,
    unknown
  >;
  if (props.blend !== 'source-over' || props.mask !== 'none') return null;
  const opacity = Number(props.opacity);
  if (opacity <= 0) return '';
  const drawn =
    kind === 'text' && text
      ? textMarkup(props, text, ids)
      : kind === 'shape'
        ? shapeMarkup(props as PropsOf<typeof shape.props>, image, ids)
        : kind === 'path'
          ? pathMarkup(props as PropsOf<typeof path.props>, image, ids)
          : {
              transform: null,
              defs: '',
              body: `<rect${attrs({ width: image.width, height: image.height, fill: String(props.color) })}/>`,
            };
  const defs = drawn.defs ? `<defs>${drawn.defs}</defs>` : '';
  return `<g${attrs({
    transform: drawn.transform,
    opacity: opacity < 100 ? n(opacity / 100) : null,
  })}>${defs}${drawn.body}</g>`;
}

/** Vector layers of one board, with the board's opacity (0–100). */
export const groupMarkup = (opacity: number, parts: string[]) =>
  opacity <= 0 || !parts.join('')
    ? ''
    : `<g${attrs({ opacity: opacity < 100 ? n(opacity / 100) : null })}>${parts.join('')}</g>`;

/**
 * Markup shown only inside `clip` (`svgPlan`'s SvgClip): a vector mask as a
 * clip path; a clip by layers as a mask of what they draw, its color made
 * white so the mask is their alpha, as the canvas clips by it.
 */
export function clippedMarkup(
  clip:
    | { type: 'path'; path: PathData }
    | {
        type: 'layers';
        opacity: number;
        layers: { kind: string; props: Record<string, unknown> }[];
      },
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
    clip.layers.map(
      (layer) => vectorMarkup(layer.kind, layer.props, image, ids) ?? '',
    ),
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

/** A whole SVG file `image` pixels big, its parts from the bottom up. */
export function svgDocument(image: Size, parts: string[]) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${attrs(
      {
        width: image.width,
        height: image.height,
        viewBox: `0 0 ${image.width} ${image.height}`,
      },
    )}>`,
    ...parts.filter(Boolean),
    '</svg>',
    '',
  ].join('\n');
}
