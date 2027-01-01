import { isCanvasBlend, svgBlend } from '../core/color/blend-modes';
import {
  type Fill,
  type GradientStop,
  paintStops,
} from '../core/paint/paint-geometry';
import { mapPath, tracePath } from '../core/path/vector-path';
import { placementBox } from '../core/place/geometry';
import { placementLinear } from '../core/place/placement';
import type { Placement, Size } from '../core/types';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { rectCorners, type ShapeOutlineProps } from '../layers/shape/geometry';
import { type LayerStyle, layerStyle } from '../layers/style';
import {
  contextMeasurer,
  fontFamilyOf,
  isVertical,
  lineHeightOf,
  measuringContext,
  setFont,
} from '../layers/text/layout';
import { type Measurer, planText } from '../layers/text/plan';
import type { VectorMark } from '../layers/vector';
import { normalizeProps } from '../schema';
import { SvgPathWriter } from '../svg/path-writer';
import { layerDrawing, markPath } from '../vector/drawing';

/*
 * A layer as CSS (Photoshop's Copy CSS): a shape's or a path's box, paint,
 * corners and outline, or a text's font and lines, where it is on the
 * picture, with its opacity, mix, shadows and stroke. What CSS has no way to
 * say is told by name, never left out in silence.
 */

/** The declarations of one element, and what of the layer they don't say. */
export type LayerCss = {
  rules: [property: string, value: string][];
  left: string[];
};

type Props = Record<string, unknown>;
type Style = Parameters<typeof setFont>[1];
/** What measures a text where there is no canvas (tests), its font's ascent and descent of its size. */
type Given = { measure: Measurer; ascent: number; descent: number };

/** A length in px, to a hundredth. */
const px = (value: number) =>
  Math.abs(value) < 0.005 ? '0' : `${Number(value.toFixed(2))}px`;
const share = (value: number) => `${Number((value * 100).toFixed(2))}%`;
const number = (value: number) => `${Number(value.toFixed(4))}`;

/** `#rrggbb` or `#rrggbbaa`, seen through by `opacity` (0–100). */
function colorAt(color: string, opacity = 100): string {
  const hex = color.replace('#', '');
  if (!/^([\da-f]{6}|[\da-f]{8})$/i.test(hex)) return color;
  const [r, g, b] = [0, 2, 4].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  );
  const own = hex.length === 8 ? Number.parseInt(hex.slice(6), 16) / 255 : 1;
  const alpha = (own * opacity) / 100;
  return alpha >= 1
    ? `#${hex.slice(0, 6)}`
    : `rgb(${r} ${g} ${b} / ${share(alpha)})`;
}

const stopsOf = (
  stops: readonly GradientStop[],
  place: (at: number) => number,
) =>
  paintStops(stops)
    .map(
      ({ at, color, alpha }) =>
        `${colorAt(color, alpha * 100)} ${share(place(at))}`,
    )
    .join(', ');

/** A fill around the middle of a box w × h as its background; null for one CSS has none for. */
function backgroundOf(fill: Fill, w: number, h: number): string | null {
  if (fill.type === 'none') return 'none';
  if (fill.type === 'color') return colorAt(fill.color);
  if (fill.type === 'linear') {
    const [dx, dy] = [fill.x2 - fill.x1, fill.y2 - fill.y1];
    const long = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / long, dy / long];
    // CSS runs from corner to corner, up first and clockwise.
    const reach = Math.abs((w / 2) * ux) + Math.abs((h / 2) * uy);
    const from = fill.x1 * ux + fill.y1 * uy;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    return `linear-gradient(${number((angle + 360) % 360)}deg, ${stopsOf(
      fill.stops,
      (at) => (from + at * long + reach) / (reach * 2),
    )})`;
  }
  if (fill.type === 'radial' && !fill.fx && !fill.fy) {
    return `radial-gradient(${px(fill.rx)} ${px(fill.ry)} at ${px(
      (fill.cx ?? 0) + w / 2,
    )} ${px((fill.cy ?? 0) + h / 2)}, ${stopsOf(fill.stops, (at) => at)})`;
  }
  return null;
}

/** Where a box w × h around (cx, cy) goes, turned and slanted as `placement` says. */
function boxRules(
  placement: Placement | null,
  cx: number,
  cy: number,
  w: number,
  h: number,
): LayerCss['rules'] {
  const rules: LayerCss['rules'] = [
    ['position', 'absolute'],
    ['left', px(cx - w / 2)],
    ['top', px(cy - h / 2)],
    ['width', px(w)],
    ['height', px(h)],
  ];
  if (!placement) return rules;
  const [a, b, c, d] = placementLinear(placement);
  const only = !placement.flipX && !placement.flipY;
  if (only && !placement.skewX && !placement.skewY) {
    if (placement.rotation) {
      rules.push(['transform', `rotate(${number(placement.rotation)}deg)`]);
    }
  } else {
    rules.push([
      'transform',
      `matrix(${[a, b, c, d].map(number).join(', ')}, 0, 0)`,
    ]);
  }
  return rules;
}

/** What a mark's outline is as a clip of its box, whose middle is its own. */
function clipOf(mark: VectorMark, w: number, h: number): string {
  const writer = new SvgPathWriter();
  const path = mapPath(markPath(mark), ({ x, y }) => ({
    x: x + w / 2,
    y: y + h / 2,
  }));
  tracePath(writer, path, (point) => point);
  const rule = mark.fillRule === 'evenodd' ? 'evenodd, ' : '';
  return `path(${rule}"${writer.d}")`;
}

function shapeCss(kind: string, props: Props, image: Size): LayerCss | null {
  const placement = props.placement as Placement;
  const plain = { ...props, blend: 'source-over', mask: 'none' };
  const made = layerDrawing(kind, plain, image);
  if (!made) return null;
  const { marks } = made.drawing;
  const mark = marks.find(({ fill }) => fill.type !== 'none') ?? marks[0];
  if (!mark) return null;
  const { width: w, height: h, cx, cy } = placementBox(placement, image);
  const left: string[] = [];
  const asIs =
    (props.effects as unknown[] | undefined)?.length ||
    (props.warp !== undefined && props.warp !== 'none');
  const round =
    !asIs && kind === 'shape' && props.shape === 'rect'
      ? props.cornerType === 'round'
        ? rectCorners(
            props as ShapeOutlineProps,
            w,
            h,
            (Number(props.radius) / 100) * Math.min(w, h),
          )
        : null
      : null;
  const ellipse =
    !asIs &&
    kind === 'shape' &&
    props.shape === 'ellipse' &&
    (Number(props.pieEnd ?? 360) - Number(props.pieStart ?? 0)) % 360 === 0;
  const { stroke } = mark;
  // An outline over the edge, or past it, makes the box larger.
  const out = !stroke
    ? 0
    : stroke.align === 'inside'
      ? 0
      : stroke.align === 'outside'
        ? stroke.width
        : stroke.width / 2;
  const boxed = !!round || ellipse;
  const grown = boxed ? out : 0;
  const [wide, high] = [w + grown * 2, h + grown * 2];
  const background = backgroundOf(mark.fill, wide, high);
  if (background === null) left.push('fill');
  const rules = boxRules(placement, cx, cy, wide, high);
  if (boxed) rules.push(['box-sizing', 'border-box']);
  rules.push(['background', background ?? 'none']);
  if (round) {
    if (round.some((value) => value > 0)) {
      const grow = round.map((value) => px(value ? value + grown : 0));
      rules.push([
        'border-radius',
        new Set(grow).size === 1 ? grow[0] : grow.join(' '),
      ]);
    }
  } else if (ellipse) rules.push(['border-radius', '50%']);
  else rules.push(['clip-path', clipOf(mark, w, h)]);
  if (stroke) {
    if (!boxed || stroke.gradient) left.push('outline');
    else {
      const line = !stroke.dashes
        ? 'solid'
        : stroke.cap === 'round' && stroke.dashes[0] < stroke.width
          ? 'dotted'
          : 'dashed';
      rules.push([
        'border',
        `${px(stroke.width)} ${line} ${colorAt(stroke.color)}`,
      ]);
      // The fill goes on under it, from the box's own edge.
      rules.push(['background-origin', 'border-box']);
    }
  }
  if (marks.length > 1) left.push('appearance');
  return { rules, left };
}

function textCss(
  props: Props & Style,
  image: Size,
  given?: Given,
): LayerCss | null {
  const context = given ? null : measuringContext();
  const measure =
    given?.measure ?? (context && contextMeasurer(context, props));
  const plan = measure && planText(props, image, measure);
  if (!plan || plan.pieces || isVertical(props) || !plan.lines.length) {
    return null;
  }
  const size = plan.px;
  let { ascent, descent } = given ?? { ascent: 0, descent: 0 };
  if (context) {
    setFont(context, props, size);
    const box = context.measureText('H');
    // Asked from the top of the letters: what is between the two is the same.
    const base = -box.alphabeticBaseline;
    ascent = (box.fontBoundingBoxAscent + base) / size;
    descent = (box.fontBoundingBoxDescent - base) / size;
  }
  const step = size * lineHeightOf(props);
  const first = plan.lines[0];
  const baseline = first.y + (measure?.baseline?.(size) ?? size * 0.8);
  // A browser sets a line's letters in the middle of its height.
  const top = baseline - (step - (ascent + descent) * size) / 2 - ascent * size;
  const wraps = props.fit === 'wrap' && props.position === 'free';
  const free = props.position === 'free';
  const placement = free ? (props.placement as Placement) : null;
  const width = wraps
    ? (placement?.width ?? 1) * image.width
    : plan.block.width;
  const pad = plan.background ? plan.lines[0].y - plan.background.y : 0;
  const height = step * plan.lines.length;
  const left: string[] = [];
  const middle = wraps ? 0 : plan.block.x + plan.block.width / 2;
  const to = placement
    ? placementLinear(placement)
    : ([1, 0, 0, 1] as [number, number, number, number]);
  const down = top + height / 2;
  const cx = plan.cx + to[0] * middle + to[2] * down;
  const cy = plan.cy + to[1] * middle + to[3] * down;
  const rules = boxRules(placement, cx, cy, width, height);
  rules.push(
    ['color', colorAt(String(props.color))],
    ['font-family', fontFamilyOf(props.font)],
    ['font-size', px(size)],
    ['font-weight', String(props.weight ?? 400)],
  );
  if (props.italic) rules.push(['font-style', 'italic']);
  rules.push(
    ['line-height', number(lineHeightOf(props))],
    ['text-align', plan.align],
    ['white-space', wraps ? 'pre-wrap' : 'pre'],
  );
  const spacing = Number(props.letterSpacing ?? 0);
  if (spacing) rules.push(['letter-spacing', `${number(spacing / 100)}em`]);
  if (props.uppercase) rules.push(['text-transform', 'uppercase']);
  if (props.smallCaps === 'small' || props.smallCaps === 'all-small') {
    rules.push([
      'font-variant-caps',
      props.smallCaps === 'small' ? 'small-caps' : 'all-small-caps',
    ]);
  }
  if (plan.background) {
    rules.push(
      ['background', colorAt(String(props.background))],
      ['border-radius', px(plan.background.radius)],
      ['outline', `${px(pad)} solid ${colorAt(String(props.background))}`],
    );
  }
  if (plan.warp) left.push('warp');
  return { rules, left };
}

/** Lengths of an effect are % of the picture's shorter side. */
function effectRules(
  style: LayerStyle,
  kind: string,
  clipped: boolean,
  image: Size,
): LayerCss {
  const unit = Math.min(image.width, image.height) / 100;
  const left: string[] = [];
  const shadows: string[] = [];
  const text = kind === 'text';
  const rules: LayerCss['rules'] = [];
  const shadow = (
    each: {
      color: string;
      opacity: number;
      size: number;
      spread: number;
      angle?: number;
      distance?: number;
    },
    inset: boolean,
  ) => {
    const angle = ((each.angle ?? 0) * Math.PI) / 180;
    const away = (each.distance ?? 0) * unit;
    const solid = (each.size * each.spread * unit) / 100;
    const parts = [
      px(-Math.cos(angle) * away),
      px(Math.sin(angle) * away),
      px(each.size * unit - solid),
      ...(text || clipped ? [] : [px(solid)]),
      colorAt(each.color, each.opacity),
    ];
    return `${inset ? 'inset ' : ''}${parts.join(' ')}`;
  };
  for (const each of style.stroke ?? []) {
    const wide = each.width * unit;
    if (each.gradient || each.pattern) left.push('stroke');
    else if (text && each.position === 'center') {
      rules.push([
        '-webkit-text-stroke',
        `${px(wide)} ${colorAt(each.color, each.opacity)}`,
      ]);
    } else if (text || clipped || each.position === 'center') {
      left.push('stroke');
    } else {
      shadows.push(
        `${each.position === 'inside' ? 'inset ' : ''}0 0 0 ${px(wide)} ${colorAt(each.color, each.opacity)}`,
      );
    }
  }
  for (const each of style.innerShadow ?? []) {
    if (text || clipped) left.push('inner shadow');
    else shadows.push(shadow(each, true));
  }
  if (style.innerGlow) {
    if (text || clipped || style.innerGlow.source === 'center') {
      left.push('inner glow');
    } else shadows.push(shadow(style.innerGlow, true));
  }
  if (style.outerGlow) shadows.push(shadow(style.outerGlow, false));
  for (const each of style.dropShadow ?? []) shadows.push(shadow(each, false));
  if (shadows.length) {
    if (clipped) left.push('shadow');
    else rules.push([text ? 'text-shadow' : 'box-shadow', shadows.join(', ')]);
  }
  for (const [key, name] of [
    ['colorOverlay', 'color overlay'],
    ['gradientOverlay', 'gradient overlay'],
    ['patternOverlay', 'pattern overlay'],
    ['bevel', 'bevel'],
    ['satin', 'satin'],
  ] as const) {
    const value = style[key as keyof LayerStyle];
    if (Array.isArray(value) ? value.length : value) left.push(name);
  }
  return { rules, left };
}

/**
 * A shape's, a path's or a text's layer as CSS, in a picture `image` px
 * large; `on` is the layer it is alone on (its opacity, mix, effects). Null
 * for one CSS can't draw (a picture, type on a path or down in columns).
 */
export function layerCss(
  { kind, props: raw }: { kind: string; props: Props },
  on: Props | null,
  image: Size,
  given?: Given,
): LayerCss | null {
  const spec = getLayerSpec(kind);
  if (!spec) return null;
  const props = normalizeProps(layerSchema(spec), raw) as Props;
  const made =
    kind === 'text'
      ? textCss(props as Props & Style, image, given)
      : kind === 'shape' || kind === 'path'
        ? shapeCss(kind, props, image)
        : null;
  if (!made) return null;
  const { rules, left } = made;
  const opacity =
    (Number(props.opacity ?? 100) / 100) * (Number(on?.opacity ?? 100) / 100);
  if (opacity < 1) rules.push(['opacity', number(opacity)]);
  for (const blend of [props.blend, on?.blend]) {
    if (!blend || blend === 'source-over') continue;
    if (isCanvasBlend(blend)) rules.push(['mix-blend-mode', svgBlend(blend)]);
    else left.push('blend mode');
  }
  if ((props.mask ?? 'none') !== 'none' || (on?.mask ?? 'none') !== 'none') {
    left.push('mask');
  }
  const style = on && layerStyle(on);
  if (style) {
    const clipped = rules.some(([property]) => property === 'clip-path');
    const effects = effectRules(style, kind, clipped, image);
    rules.push(...effects.rules);
    left.push(...effects.left);
  }
  return { rules, left: [...new Set(left)] };
}

/** The declarations of one element as a rule by a class of `name`. */
export function cssRule(name: string, { rules, left }: LayerCss): string {
  const safe =
    name
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^(?=\d)/, 'layer-') || 'layer';
  return [
    `.${safe} {`,
    ...rules.map(([property, value]) => `  ${property}: ${value};`),
    ...(left.length ? [`  /* Not in CSS: ${left.join(', ')} */`] : []),
    '}',
  ].join('\n');
}
