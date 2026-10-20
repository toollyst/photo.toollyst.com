import { rgbOfHex } from '../core/color-space';
import type { Fill } from '../core/paint-geometry';
import {
  litColor,
  type ThreeDKind,
  type ThreeDSettings,
  threeDFaces,
} from '../core/three-d';
import type { PathData } from '../core/vector-path';
import { prop } from '../schema';
import type { VectorMark, VectorTracer } from './vector';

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
    hint: 'Makes it a 3D object, as Illustrator’s 3D and Materials: a plane turned in space, extruded to a depth, or revolved around its left edge, lit by one light.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'plane', label: 'Plane' },
      { value: 'extrude', label: 'Extrude' },
      { value: 'revolve', label: 'Revolve' },
    ],
  }),
  threeDDepth: prop.number({
    label: 'Depth',
    default: 10,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    of: 'short',
    visible: extruded,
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
): VectorMark[] {
  const num = (key: string, fallback: number) => {
    const value = Number(values[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  const settings: ThreeDSettings = {
    kind: values.threeD as ThreeDKind,
    depth: (num('threeDDepth', 10) / 100) * short,
    cap: values.threeDCap !== false,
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
  return threeDFaces(path, box, settings).map((face): VectorMark => {
    const lit = hex(litColor(color, shade, face));
    return {
      trace: (to: VectorTracer) => {
        for (const loop of face.loops) {
          loop.forEach((point, i) => {
            if (i) to.lineTo(point.x, point.y);
            else to.moveTo(point.x, point.y);
          });
          to.closePath();
        }
      },
      fill: { type: 'color', color: lit },
      fillRule: 'evenodd',
      stroke: { color: lit, width: 0.5, join: 'round' },
    };
  });
}
