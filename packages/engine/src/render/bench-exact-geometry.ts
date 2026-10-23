import { toLinear, toSrgb } from '../core/color-space';
import { fitAspect, parseAspect, pixelRect } from '../core/geometry';
import { resamplePixels } from '../core/resample-filter';
import type { Stroke } from '../core/types';
import { displace as displaceLevels } from '../filters/displace';
import { distort as distortPlanes } from '../filters/distort';
import {
  defringe,
  guidedUpright,
  lensCorrect,
  type Upright,
} from '../filters/lens';
import {
  quadOf,
  perspectiveCrop as straighten,
  straightenedSize,
} from '../filters/perspective';
import { perspectiveWarpMap, warpPlanes } from '../filters/perspective-warp';
import { type PuppetMode, pinsOf, puppetField } from '../filters/puppet';
import { contentAwareScale as carve } from '../filters/seam-carve';
import { remapPixels, wideAngleMap } from '../filters/wide-angle';
import { borderLayout } from '../layers/border/spec';
import { collagePlan, PLACEHOLDER } from '../layers/collage/plan';
import { seamPlan, skinOf } from '../layers/content-aware-scale/plan';
import { guideLines } from '../layers/lens-correction/spec';
import {
  type ResizeProps,
  resizeFilter,
  resizePlan,
  resizeTargetAt,
  SMOOTHING_FILTERS,
} from '../layers/resize/spec';
import {
  straightenedSize as tiltedSize,
  tiltMap,
  turnedSize,
} from '../layers/transform/spec';
import { wideAngleSettings } from '../layers/wide-angle/spec';
import { createCanvas } from './canvas';
import { exactBlur, exactMapped } from './exact';
import { meshOf } from './gpu/resample';
import { displacePixels, liquifyField } from './liquify';

/*
 * The layers that move or resample pixels (geometry, and the pixel layers
 * that bend the picture), worked out exactly in floats on the CPU from the
 * same pure functions the 8-bit engine uses, given floats instead of bytes
 * (nothing rounded): what the GPU engine must give where the 8-bit result
 * is rounded or left to the canvas (docs/high-bit-pipeline.md §7). As
 * `bench-exact.ts`'s: the layer's settings and the picture as straight
 * RGBA floats (0–1) in, the result the same way out, at its own size.
 * Slow; for checks only.
 */

type Props = Record<string, unknown>;
type Picture = (
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
) => Float32Array;

/** Straight floats 0–1 as levels 0–255, unrounded, and back. */
const levels = (floats: Float32Array) =>
  Float32Array.from(floats, (v) => v * 255);
const unit = (levels: Float32Array) =>
  Float32Array.from(levels, (v) => v / 255);

/** Straight floats as premultiplied planes (0–255), in light when `linear`, and back. */
function planesOf(source: Float32Array, linear = false) {
  const data = new Float32Array(source.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = source[i + 3];
    for (let c = 0; c < 3; c++) {
      const v = linear ? toLinear(source[i + c]) : source[i + c];
      data[i + c] = v * 255 * a;
    }
    data[i + 3] = a * 255;
  }
  return data;
}
function floatsOfPlanes(data: Float32Array, linear = false) {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    out[i + 3] = a / 255;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const v = data[i + c] / a;
      out[i + c] = linear ? toSrgb(v) : v;
    }
  }
  return out;
}

/** A `#rrggbb`, `#rrggbbaa` or `transparent` setting as straight RGBA, 0–1. */
function rgbaOf(color: string): number[] {
  if (color === 'transparent') return [0, 0, 0, 0];
  const value = Number.parseInt(color.slice(1, 7), 16) || 0;
  const alpha =
    color.length === 9
      ? (Number.parseInt(color.slice(7, 9), 16) || 0) / 255
      : 1;
  return [
    (value >> 16) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
    alpha,
  ];
}

/**
 * A rounded box's coverage as the canvas draws it (the shape is the
 * canvas's; the colors are mixed here), in a `width` × `height` mask's
 * alpha.
 */
function coverage(
  width: number,
  height: number,
  box: { x: number; y: number; w: number; h: number },
  radius: number,
): Float32Array {
  const [, context] = createCanvas(width, height);
  context.fillStyle = '#ffffff';
  context.beginPath();
  context.roundRect(box.x, box.y, box.w, box.h, radius);
  context.fill();
  return unit(
    Float32Array.from(context.getImageData(0, 0, width, height).data),
  );
}

/** `top` over `below` where `mask` (alpha) shows it, as a canvas clips a drawing: straight in, straight out. */
function overThrough(
  below: Float32Array,
  top: Float32Array,
  mask: Float32Array,
) {
  const out = new Float32Array(below.length);
  for (let i = 0; i < below.length; i += 4) {
    const k = mask[i + 3];
    const ta = top[i + 3] * k;
    const ba = below[i + 3] * (1 - ta);
    const a = ta + ba;
    out[i + 3] = a;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) {
      out[i + c] = (top[i + c] * ta + below[i + c] * ba) / a;
    }
  }
  return out;
}

/** A `width` × `height` picture all one straight color. */
function solid(width: number, height: number, color: number[]) {
  const out = new Float32Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) out.set(color, i);
  return out;
}

/** The picture on a larger canvas over the border's color, cut to its rounded corners. */
const border: Picture = (props, source, width, height) => {
  const layout = borderLayout(
    { width, height },
    props as Parameters<typeof borderLayout>[1],
  );
  if (!layout) return source;
  const background = rgbaOf(String(props.color));
  const top = new Float32Array(layout.width * layout.height * 4);
  for (let y = 0; y < height; y++) {
    const at = ((layout.y + y) * layout.width + layout.x) * 4;
    top.set(source.subarray(y * width * 4, (y + 1) * width * 4), at);
  }
  const whole = solid(layout.width, layout.height, [1, 1, 1, 1]);
  const out = overThrough(
    solid(layout.width, layout.height, background),
    top,
    whole,
  );
  if (layout.radius > 0) {
    const shape = coverage(
      layout.width,
      layout.height,
      { x: 0, y: 0, w: layout.width, h: layout.height },
      layout.radius,
    );
    for (let i = 3; i < out.length; i += 4) out[i] *= shape[i];
  }
  return out;
};

/** The collage of this photo alone (no other photos open): each cell through its rounded shape. */
const collage: Picture = (props, source, width, height) => {
  const plan = collagePlan(
    [{ width, height }],
    props as Parameters<typeof collagePlan>[1],
    1,
  );
  const size = {
    width: Math.max(1, Math.round(plan.width)),
    height: Math.max(1, Math.round(plan.height)),
  };
  let out = solid(size.width, size.height, rgbaOf(String(props.background)));
  for (const { box, radius, drawn } of plan.cells) {
    let top: Float32Array;
    if (drawn) {
      const mesh = meshOf(
        (s, t) => [drawn.x + s * drawn.w, drawn.y + t * drawn.h],
        size,
        null,
      );
      top = mesh
        ? exactMapped(
            source,
            width,
            height,
            mesh.points,
            mesh.cells,
            size,
            true,
          )
        : new Float32Array(size.width * size.height * 4);
    } else {
      top = solid(size.width, size.height, [...PLACEHOLDER]);
    }
    out = overThrough(out, top, coverage(size.width, size.height, box, radius));
  }
  return out;
};

const crop: Picture = (props, source, width, height) => {
  const image = { width, height };
  const r = pixelRect(
    fitAspect(
      props.area as { x: number; y: number; width: number; height: number },
      parseAspect(props.aspect),
      image,
    ),
    image,
  );
  const out = new Float32Array(r.width * r.height * 4);
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * width + r.x) * 4;
    out.set(source.subarray(from, from + r.width * 4), y * r.width * 4);
  }
  return out;
};

const resize: Picture = (props, source, width, height) => {
  const input = { width, height };
  const p = props as ResizeProps;
  const target = resizeTargetAt(input, p, 1);
  if (!target) return source;
  const plan = resizePlan(input, target, p);
  const method =
    resizeFilter(p.smoothing, plan.area, plan.width, plan.height) ??
    SMOOTHING_FILTERS[p.smoothing] ??
    'nearest';
  return unit(
    resamplePixels(
      { data: levels(source), width, height },
      plan.width,
      plan.height,
      method,
      p.reduceNoise,
    ).data,
  );
};

/** A quarter turn or flip, whole pixels (`render.ts`'s `turn`). */
function turned(
  source: Float32Array,
  width: number,
  height: number,
  degrees: number,
  flipH: boolean,
  flipV: boolean,
) {
  const size = turnedSize({ width, height }, degrees);
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.round(Math.cos(theta));
  const sin = Math.round(Math.sin(theta));
  const out = new Float32Array(size.width * size.height * 4);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const px = x + 0.5 - size.width / 2;
      const py = y + 0.5 - size.height / 2;
      const qx = (flipH ? -1 : 1) * (cos * px + sin * py) + width / 2;
      const qy = (flipV ? -1 : 1) * (-sin * px + cos * py) + height / 2;
      const from = (Math.floor(qy) * width + Math.floor(qx)) * 4;
      out.set(source.subarray(from, from + 4), (y * size.width + x) * 4);
    }
  }
  return { data: out, ...size };
}

/** Rotate, flip and straighten (Crop or Expand), as the GPU draws a tilt: `drawMesh` bicubic. */
const transform: Picture = (props, source, width, height) => {
  const turn = turned(
    source,
    width,
    height,
    Number(props.rotate),
    props.flipH === true,
    props.flipV === true,
  );
  const angle = Number(props.angle);
  if (!angle) return turn.data;
  const size = tiltedSize(turn, angle, String(props.edges));
  const mesh = meshOf(tiltMap(turn, angle, size), size, null);
  const out = mesh
    ? exactMapped(
        turn.data,
        turn.width,
        turn.height,
        mesh.points,
        mesh.cells,
        size,
        true,
      )
    : new Float32Array(size.width * size.height * 4);
  const background = String(props.background);
  if (props.edges !== 'expand' || background === 'transparent') return out;
  const value = Number.parseInt(background.slice(1, 7), 16);
  const below = [value >> 16, (value >> 8) & 255, value & 255].map(
    (v) => v / 255,
  );
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    for (let c = 0; c < 3; c++) {
      out[i + c] = out[i + c] * a + below[c] * (1 - a);
    }
    out[i + 3] = 1;
  }
  return out;
};

/** A picture read through a map of pixels' corners, clear past its edges (`remapPixels`). */
function remapped(
  source: Float32Array,
  width: number,
  height: number,
  map: Float32Array,
) {
  const out = new Float32Array(source.length);
  remapPixels({ data: levels(source), width, height }, map, out);
  return unit(out);
}

const wideAngle: Picture = (props, source, width, height) =>
  remapped(
    source,
    width,
    height,
    wideAngleMap(
      wideAngleSettings(props as Parameters<typeof wideAngleSettings>[0]),
      width,
      height,
    ),
  );

const perspectiveWarp: Picture = (props, source, width, height) => {
  const map = perspectiveWarpMap(
    warpPlanes(
      props.planes as Stroke[],
      props.warped as Stroke[],
      width,
      height,
    ),
    width,
    height,
  );
  return map ? remapped(source, width, height, map) : source;
};

const distort: Picture = (props, source, width, height) =>
  floatsOfPlanes(
    distortPlanes(
      { width, height, data: planesOf(source) },
      props as Parameters<typeof distortPlanes>[1],
    ).data,
  );

/** A picture read through a liquify-like field, edges held (`displacePixels`). */
function displaced(
  source: Float32Array,
  width: number,
  height: number,
  field: ReturnType<typeof liquifyField>,
) {
  if (!field) return source;
  const out = new Float32Array(source.length);
  displacePixels({ data: levels(source), width, height }, field, out);
  return unit(out);
}

const liquify: Picture = (props, source, width, height) =>
  displaced(
    source,
    width,
    height,
    liquifyField(props.strokes as Stroke[], width, height),
  );

const puppet: Picture = (props, source, width, height) =>
  displaced(
    source,
    width,
    height,
    puppetField(
      pinsOf(props.pins as Stroke[]),
      width,
      height,
      String(props.mode) as PuppetMode,
      1 / Number(props.reach),
    ),
  );

/** Displace by the picture itself (the layer's own input, as under no layer), stretched to it. */
const displace: Picture = (props, source, width, height) => {
  const smooth = Number(props.smooth);
  const map = levels(
    smooth > 0 ? exactBlur(source, width, height, smooth) : source,
  );
  // Where the map shows nothing it is black, as a canvas holds it.
  for (let i = 0; i < map.length; i += 4) {
    if (map[i + 3] < 0.5) map.fill(0, i, i + 3);
  }
  if (props.centered) {
    const sum = [0, 0];
    let n = 0;
    for (let i = 0; i < map.length; i += 4) {
      if (map[i + 3] < 0.5) continue;
      sum[0] += map[i];
      sum[1] += map[i + 1];
      n++;
    }
    for (let i = 0; n && i < map.length; i += 4) {
      map[i] += 128 - sum[0] / n;
      map[i + 1] += 128 - sum[1] / n;
    }
  }
  return unit(
    displaceLevels(
      { data: levels(source), width, height },
      { data: map, width, height },
      Number(props.horizontal),
      Number(props.vertical),
      props.edges === 'wrap' ? 'wrap' : 'repeat',
    ),
  );
};

const lensCorrection: Picture = (props, source, width, height) => {
  const upright = props.upright as Upright;
  const measured =
    upright === 'guided'
      ? guidedUpright(
          guideLines(props.guides as Stroke[]),
          width,
          height,
          Number(props.distortion),
        )
      : null;
  const corrected = floatsOfPlanes(
    lensCorrect(
      { width, height, data: planesOf(source, true) },
      { ...(props as Parameters<typeof lensCorrect>[1]), upright },
      measured,
    ).data,
    true,
  );
  const out = levels(corrected);
  defringe(out, width, height, Number(props.purple), Number(props.green));
  return unit(out);
};

const perspectiveCrop: Picture = (props, source, width, height) => {
  const quad = quadOf(
    props.top as Parameters<typeof quadOf>[0],
    props.bottom as Parameters<typeof quadOf>[1],
    width,
    height,
  );
  const size = straightenedSize(quad, parseAspect(props.aspect));
  const out = straighten(
    { data: levels(source), width, height },
    quad,
    size.width,
    size.height,
  );
  return out ? unit(out.data) : source;
};

/** Seams taken out or doubled, the rest scaled as Smooth scales. */
const contentAwareScale: Picture = (props, source, width, height) => {
  const plan = seamPlan(
    { width, height },
    props as Parameters<typeof seamPlan>[1],
  );
  if (!plan) return source;
  const carved = carve(
    { data: levels(source), width, height },
    plan.carved.width,
    plan.carved.height,
    props.protectSkin ? skinOf : undefined,
  );
  return unit(
    resamplePixels(
      carved,
      plan.to.width,
      plan.to.height,
      SMOOTHING_FILTERS.high,
    ).data,
  );
};

/** A stroke of points (0–1), as the layers' strokes hold them. */
const stroke = (points: number[], more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 20,
  points,
  ...more,
});

/** A plane on the picture and where its corners went. */
const plane = [stroke([0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9])];
const warped = [stroke([0.15, 0.05, 0.85, 0.2, 0.95, 0.8, 0.05, 0.95])];

/** Settings tried over the bench's, and the exact result for them. */
export const GEOMETRY_PICTURES: Record<
  string,
  { cases: Props[]; picture: Picture }
> = {
  border: {
    cases: [{}, { mode: 'aspect', aspect: '4:5', radius: 0, color: '#203040' }],
    picture: border,
  },
  collage: {
    cases: [
      { width: 900 },
      { layout: 'join-row', width: 1000, radius: 0 },
      { layout: 'big-left', fit: 'contain', width: 800, cell: 'photo' },
    ],
    picture: collage,
  },
  'content-aware-scale': {
    cases: [
      {},
      { width: 70, height: 100, amount: 100 },
      { width: 120, height: 85, protectSkin: true },
    ],
    picture: contentAwareScale,
  },
  crop: {
    cases: [
      { area: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 } },
      { area: { x: 0.3, y: 0.05, width: 0.6, height: 0.9 }, aspect: '1:1' },
    ],
    picture: crop,
  },
  resize: {
    cases: [
      {},
      { scale: 30, smoothing: 'bicubic-sharper' },
      { smoothing: 'preserve-details', reduceNoise: 0 },
      { scale: 45, smoothing: 'automatic' },
      { scale: 210, smoothing: 'pixelated' },
      { scale: 20, smoothing: 'low' },
    ],
    picture: resize,
  },
  transform: {
    cases: [
      {},
      { angle: -7, edges: 'expand', background: '#ffffff' },
      { rotate: 90, flipH: true, angle: 0 },
      { rotate: 270, flipV: true, angle: 3 },
    ],
    picture: transform,
  },
  'wide-angle': {
    cases: [{}, { correction: 'perspective', scale: 80 }],
    picture: wideAngle,
  },
  'perspective-warp': {
    cases: [{ planes: plane, warped }],
    picture: perspectiveWarp,
  },
  distort: {
    cases: [{}, { method: 'twirl' }, { method: 'wave' }, { method: 'polar' }],
    picture: distort,
  },
  liquify: {
    cases: [
      {
        strokes: [
          stroke([0.3, 0.4, 0.45, 0.45, 0.6, 0.5], {
            mode: 'push',
            strength: 60,
          }),
        ],
      },
      {
        strokes: [
          stroke([0.5, 0.5], { mode: 'twirl', strength: 80, size: 40 }),
          stroke([0.2, 0.7], { mode: 'bloat', strength: 70, size: 25 }),
        ],
      },
    ],
    picture: liquify,
  },
  puppet: {
    cases: [
      {
        pins: [
          stroke([0.2, 0.2]),
          stroke([0.8, 0.8]),
          stroke([0.5, 0.5, 0.6, 0.4]),
        ],
      },
    ],
    picture: puppet,
  },
  displace: {
    cases: [
      { from: 'under' },
      { from: 'under', centered: true, edges: 'wrap', smooth: 0 },
    ],
    picture: displace,
  },
  'lens-correction': {
    cases: [{}, { purple: 80, green: 0, distortion: -30, rotate: 0 }],
    picture: lensCorrection,
  },
  'perspective-crop': {
    cases: [
      {
        top: { x1: 0.1, y1: 0.05, x2: 0.85, y2: 0.15 },
        bottom: { x1: 0.05, y1: 0.9, x2: 0.95, y2: 0.8 },
      },
      {
        top: { x1: 0.2, y1: 0.2, x2: 0.7, y2: 0.1 },
        bottom: { x1: 0.25, y1: 0.7, x2: 0.8, y2: 0.95 },
        aspect: '4:5',
      },
    ],
    picture: perspectiveCrop,
  },
};
