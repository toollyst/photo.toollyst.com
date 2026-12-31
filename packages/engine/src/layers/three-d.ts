import { rgbOfHex } from '../core/color/color-space';
import {
  type Fill,
  type FillProps,
  fillOf,
} from '../core/paint/paint-geometry';
import { mapPath, type PathData, pathInto } from '../core/path/vector-path';
import {
  type BevelShape,
  litColor,
  type ThreeDFront,
  type ThreeDKind,
  type ThreeDSettings,
  threeDScene,
} from '../core/three-d';
import type { Size } from '../core/types';
import { prop } from '../schema';
import { artMarks, type BrushArtLookup, threeDArtId } from './brushes';
import { liveOutline } from './live-effects';
import { NO_FILL, type VectorMark, type VectorTracer } from './vector';

/*
 * Illustrator's 3D and Materials on a shape or path: the values (`threeD`
 * and those after it, none by default so old documents draw as they did)
 * and the marks it draws instead of its fill and outline, the faces
 * `core/three-d.ts` turns, lights and orders, each a polygon in its lit
 * color. Plain polygons: the canvas, SVG and PDF draw them alike.
 */

type Values = Record<string, unknown>;

const on = (values: Values) => !!values.threeD && values.threeD !== 'none';
const extruded = (values: Values) => values.threeD === 'extrude';
const revolved = (values: Values) => values.threeD === 'revolve';
const inflated = (values: Values) => values.threeD === 'inflate';
const deep = (values: Values) => extruded(values) || inflated(values);
const mapped = (values: Values) =>
  on(values) && typeof values.threeDArt === 'string' && values.threeDArt !== '';
const beveled = (values: Values) =>
  extruded(values) && !!values.threeDBevel && values.threeDBevel !== 'none';

const angle = (label: string, fallback: number) =>
  prop.number({
    label,
    default: fallback,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: on,
  });

const share = (label: string, fallback: number, hint?: string) =>
  prop.number({
    label,
    hint,
    default: fallback,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible: on,
  });

/** The 3D values shapes and paths take. */
export const threeDProps = () => ({
  threeD: prop.select({
    label: '3D',
    hint: 'Makes it a 3D object, as Illustrator’s 3D and Materials: a plane turned in space, extruded to a depth, revolved around its left edge, or inflated like a pillow, lit by one light.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'plane', label: 'Plane' },
      { value: 'extrude', label: 'Extrude' },
      { value: 'revolve', label: 'Revolve' },
      { value: 'inflate', label: 'Inflate' },
    ],
  }),
  threeDDepth: prop.number({
    label: 'Depth',
    default: 10,
    // Illustrator's 3D Extrude depth goes to 2000 pt (RT-180; was 100%).
    min: 0,
    max: 200,
    sliderMax: 100,
    unit: '%',
    slider: true,
    of: 'short',
    visible: deep,
  }),
  threeDVolume: prop.number({
    label: 'Volume',
    hint: 'How round it puffs: 0 rises straight from its edge, 100 is round.',
    default: 50,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible: inflated,
  }),
  threeDBothSides: prop.boolean({
    label: 'Inflate both sides',
    hint: 'Puffs its back too; off, its back is flat.',
    default: false,
    visible: inflated,
  }),
  threeDTwist: prop.number({
    label: 'Twist',
    hint: 'How far its back turns from its front, the sides twisting between.',
    default: 0,
    min: -360,
    max: 360,
    unit: '°',
    slider: true,
    visible: extruded,
  }),
  threeDTaper: prop.number({
    label: 'Taper',
    hint: 'Its back’s size, as a share of its front: the sides narrow to it.',
    default: 100,
    min: 1,
    max: 100,
    unit: '%',
    slider: true,
    visible: extruded,
  }),
  threeDBevel: prop.select({
    label: 'Bevel',
    hint: 'Cuts its front edge in, as Illustrator’s Bevel: straight, round, hollow or in a step.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'classic', label: 'Classic' },
      { value: 'round', label: 'Round' },
      { value: 'cove', label: 'Cove' },
      { value: 'step', label: 'Step' },
    ],
    visible: extruded,
  }),
  threeDBevelWidth: prop.number({
    label: 'Bevel width',
    default: 3,
    min: 0,
    max: 50,
    unit: '%',
    slider: true,
    of: 'short',
    visible: beveled,
  }),
  threeDBevelHeight: prop.number({
    label: 'Bevel height',
    default: 3,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    of: 'short',
    visible: beveled,
  }),
  threeDBevelBoth: prop.boolean({
    label: 'Bevel both sides',
    hint: 'Cuts its back edge in too.',
    default: false,
    visible: beveled,
  }),
  threeDArt: prop.text({
    label: 'Mapped artwork',
    hint: 'The stepId or layer id of the layer laid on its front (a revolve: round its side, as a label), as Illustrator’s Map Art; change that layer and the front follows.',
    default: '',
    maxLength: 64,
    visible: () => false,
  }),
  threeDArtScale: prop.number({
    label: 'Artwork size',
    hint: 'Its size, as a share of what fits on the front (a revolve: on its side, unrolled).',
    default: 100,
    min: 1,
    max: 400,
    unit: '%',
    slider: true,
    visible: mapped,
  }),
  threeDArtX: prop.number({
    label: 'Artwork across',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible: mapped,
  }),
  threeDArtY: prop.number({
    label: 'Artwork down',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible: mapped,
  }),
  threeDCap: prop.boolean({
    label: 'Cap',
    hint: 'Closes its front and back; off, it is hollow.',
    default: true,
    visible: extruded,
  }),
  threeDRevolve: prop.number({
    label: 'Revolve angle',
    default: 360,
    min: 1,
    max: 360,
    unit: '°',
    slider: true,
    visible: revolved,
  }),
  threeDOffset: prop.number({
    label: 'Axis offset',
    hint: 'How far right of its left edge it revolves around.',
    default: 0,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    of: 'short',
    visible: revolved,
  }),
  // Illustrator's Off-Axis Front.
  threeDRotateX: angle('Rotate X', -18),
  threeDRotateY: angle('Rotate Y', -26),
  threeDRotateZ: angle('Rotate Z', 8),
  threeDPerspective: prop.number({
    label: 'Perspective',
    default: 0,
    min: 0,
    max: 160,
    unit: '°',
    slider: true,
    visible: on,
  }),
  threeDLightAngle: angle('Light direction', -45),
  threeDLightHeight: prop.number({
    label: 'Light height',
    default: 45,
    min: 0,
    max: 90,
    unit: '°',
    slider: true,
    visible: on,
  }),
  threeDIntensity: share('Light intensity', 100),
  threeDAmbient: share('Ambient light', 40),
  threeDHighlight: share('Highlight', 30),
  threeDShade: prop.color({
    label: 'Shading color',
    default: '#000000',
    visible: on,
  }),
});

/** The 3D values' names, as help folds them. */
export const THREE_D_KEYS = Object.keys(threeDProps());

/** Whether `values` make a 3D object. */
export const isThreeD = on;

/** The color a face is lit from: the fill's, or a gradient's middle. */
function baseColor(fill: Fill, stroke: unknown): number[] {
  if (fill.type === 'color') return rgbOfHex(fill.color);
  if (fill.type === 'linear' || fill.type === 'radial') {
    const sum = [0, 0, 0];
    for (const stop of fill.stops) {
      const rgb = rgbOfHex(stop.color);
      for (let c = 0; c < 3; c++) sum[c] += rgb[c];
    }
    return sum.map((value) => value / Math.max(1, fill.stops.length));
  }
  return rgbOfHex(typeof stroke === 'string' ? stroke : '#808080');
}

const hex = (rgb: readonly number[]) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** A face as drawn: its loops (pixels around the box's middle) and its lit color. */
type LitFace = { loops: { x: number; y: number }[][]; color: string };

/** The faces of `path` (pixels around its box's middle), lit, back to front. */
function litFaces(
  values: Values,
  path: PathData,
  box: { width: number; height: number },
  short: number,
  fill: Fill,
): LitFace[] {
  return litScene(values, path, box, short, fill).faces;
}

/** The faces of `path`, lit, back to front, and its front when it shows. */
function litScene(
  values: Values,
  path: PathData,
  box: { width: number; height: number },
  short: number,
  fill: Fill,
): { faces: LitFace[]; front: ThreeDFront | null } {
  const num = (key: string, fallback: number) => {
    const value = Number(values[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  const settings: ThreeDSettings = {
    kind: values.threeD as ThreeDKind,
    depth: (num('threeDDepth', 10) / 100) * short,
    volume: num('threeDVolume', 50) / 100,
    bothSides: values.threeDBothSides === true,
    cap: values.threeDCap !== false,
    twist: num('threeDTwist', 0),
    bevel:
      typeof values.threeDBevel === 'string' && values.threeDBevel !== 'none'
        ? {
            shape: values.threeDBevel as BevelShape,
            width: (num('threeDBevelWidth', 3) / 100) * short,
            height: (num('threeDBevelHeight', 3) / 100) * short,
            bothSides: values.threeDBevelBoth === true,
          }
        : undefined,
    taper: num('threeDTaper', 100) / 100,
    rotateX: num('threeDRotateX', -18),
    rotateY: num('threeDRotateY', -26),
    rotateZ: num('threeDRotateZ', 8),
    perspective: num('threeDPerspective', 0),
    revolve: num('threeDRevolve', 360),
    offset: (num('threeDOffset', 0) / 100) * short,
    lightAngle: num('threeDLightAngle', -45),
    lightHeight: num('threeDLightHeight', 45),
    intensity: num('threeDIntensity', 100) / 100,
    ambient: num('threeDAmbient', 40) / 100,
    highlight: num('threeDHighlight', 30) / 100,
  };
  const color = baseColor(fill, values.stroke);
  const shade = rgbOfHex(
    typeof values.threeDShade === 'string' ? values.threeDShade : '#000000',
  );
  const { faces, front } = threeDScene(path, box, settings);
  return {
    faces: faces.map((face) => ({
      loops: face.loops,
      color: hex(litColor(color, shade, face)),
    })),
    front,
  };
}

/** Its front's loops as a tracer draws them (a clip). */
const traceLoops =
  (loops: { x: number; y: number }[][]) => (to: VectorTracer) => {
    for (const loop of loops) {
      loop.forEach((point, i) => {
        if (i) to.lineTo(point.x, point.y);
        else to.moveTo(point.x, point.y);
      });
      to.closePath();
    }
  };

/**
 * Artwork mapped on a 3D front (Illustrator's Map Art): the layer
 * `threeDArt` fitted in the front's flat box, scaled and moved as its
 * values say, laid on the front as it turns, kept inside it. Vectors stay
 * vectors; a picture is bent pixels (the canvas only).
 */
function mappedArt(
  values: Values,
  front: ThreeDFront,
  art: BrushArtLookup | undefined,
): VectorMark[] {
  const id = threeDArtId(values);
  const found = id && art ? art(id) : null;
  if (!found) return [];
  const xs = front.flat.flat().map((p) => p.x);
  const ys = front.flat.flat().map((p) => p.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const aw = found.bounds.width || 1;
  const ah = found.bounds.height || 1;
  const num = (key: string, fallback: number) => {
    const value = Number(values[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  const scale =
    Math.min(width / aw, height / ah) * (num('threeDArtScale', 100) / 100);
  if (!(scale > 0)) return [];
  const middle = front.center ?? {
    x: left + width / 2,
    y: top + height / 2,
  };
  const cx = middle.x + (num('threeDArtX', 0) / 100) * width;
  const cy = middle.y + (num('threeDArtY', 0) / 100) * height;
  const map = (u: number, v: number) =>
    front.map(cx + (u - 0.5) * aw * scale, cy + v * ah * scale);
  const clip = traceLoops(front.drawn);
  if (found.marks) {
    return artMarks(found, map, false, scale, (color) => color).map((mark) => ({
      ...mark,
      brushed: undefined,
      clip,
    }));
  }
  if (!found.picture) return [];
  return [
    {
      trace: () => {},
      fill: { type: 'none' },
      painted: {
        type: 'picture',
        picture: found.picture,
        places: [{ map, rigid: false }],
        colorize: 'none',
        stroke: '#000000',
      },
      clip,
    },
  ];
}

/** A hair of a face's own color around it, in pixels: faces meet with no seam. */
export const FACE_SEAM = 0.5;

/**
 * What a 3D shape or path draws: each face of `path` (pixels around its
 * box's middle, `box` its size) in its lit color, back to front. Each face
 * is edged in its own color, a hair wide, so faces meet with no seam.
 */
export function threeDMarks(
  values: Values,
  path: PathData,
  box: { width: number; height: number },
  short: number,
  fill: Fill,
  art?: BrushArtLookup,
): VectorMark[] {
  const { faces, front } = litScene(values, path, box, short, fill);
  return [
    ...faces.map(
      ({ loops, color }): VectorMark => ({
        trace: traceLoops(loops),
        fill: { type: 'color', color },
        fillRule: 'evenodd',
        stroke: { color, width: FACE_SEAM, join: 'round' },
        face: loops,
      }),
    ),
    ...(front ? mappedArt(values, front, art) : []),
  ];
}

/**
 * A 3D shape's or path's faces as Expand Appearance makes them paths: each
 * face's loops in 0–1 units of the layer's box (`path` the outline in
 * those units, `box` its size and `image` the picture's, in pixels; its
 * live effects and envelope bent in first, as it draws) and its lit color,
 * back to front. Only a closed outline fills, as it draws.
 */
export function threeDBoxFaces(
  values: Values,
  path: PathData,
  box: Size,
  image: Size,
): { path: PathData; color: string }[] {
  const w = box.width || 1;
  const h = box.height || 1;
  const short = Math.min(image.width, image.height);
  const around = mapPath(path, ({ x, y }) => ({
    x: (x - 0.5) * w,
    y: (y - 0.5) * h,
  }));
  const whole =
    liveOutline(values, around, { width: w, height: h }, short)?.flat() ??
    around;
  const fill = whole.some((subpath) => subpath.closed)
    ? fillOf(values as FillProps, w, h, short)
    : NO_FILL;
  const rect = { x: -w / 2, y: -h / 2, width: w, height: h };
  return litFaces(values, whole, { width: w, height: h }, short, fill).map(
    ({ loops, color }) => ({
      color,
      path: pathInto(
        loops.map((loop) => ({ closed: true, points: loop })),
        rect,
      ),
    }),
  );
}
