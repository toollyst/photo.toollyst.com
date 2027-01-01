import { toLinear, toSrgb } from '../../core/color/color-space';
import { type FlatField, flatten } from '../../core/flat-field';
import { resamplePixels } from '../../core/pixels/resample-filter';
import { type TrimBy, trimBoxOfFloats } from '../../core/pixels/trim';
import { fitAspect, parseAspect, pixelRect } from '../../core/place/geometry';
import type { Stroke } from '../../core/types';
import { displace as displaceLevels } from '../../filters/displace';
import { distort as distortPlanes } from '../../filters/distort';
import {
  defringe,
  guidedUpright,
  lensCorrect,
  measureLines,
  type Upright,
} from '../../filters/lens';
import {
  quadOf,
  perspectiveCrop as straighten,
  straightenedSize,
} from '../../filters/perspective';
import { perspectiveWarpMap, warpPlanes } from '../../filters/perspective-warp';
import { type PuppetMode, pinsOf, puppetField } from '../../filters/puppet';
import { contentAwareScale as carve } from '../../filters/seam-carve';
import { remapPixels, wideAngleMap } from '../../filters/wide-angle';
import { borderLayout } from '../../layers/border/spec';
import { collagePlan, PLACEHOLDER } from '../../layers/collage/plan';
import { seamPlan, skinOf } from '../../layers/content-aware-scale/plan';
import { evensLight, guideLines } from '../../layers/lens-correction/spec';
import { anchorShare } from '../../layers/options';
import {
  type ResizePlan,
  type ResizeProps,
  resizeFilter,
  resizePlan,
  resizeTargetAt,
  SMOOTHING_FILTERS,
} from '../../layers/resize/spec';
import {
  straightenedSize as tiltedSize,
  tiltMap,
  turnedSize,
} from '../../layers/transform/spec';
import { wideAngleSettings } from '../../layers/wide-angle/spec';
import { fillEdges } from '../../stack/fill-edges';
import { createCanvas } from '../canvas';
import { exactBlur, exactMapped } from '../exact';
import { meshOf } from '../gpu/resample';
import { displacePixels, liquifyField } from '../strokes/liquify';

/*
 * The layers that move or resample pixels (geometry, and the pixel layers
 * that bend the picture), worked out exactly in floats on the CPU from the
 * same pure functions the 8-bit engine uses, given floats instead of bytes
 * (nothing rounded): what the GPU engine must give where the 8-bit result
 * is rounded or left to the canvas (docs/high-bit-pipeline.md §7). As
 * `bench-exact.ts`'s: the layer's settings and the picture as straight
 * RGBA floats (0–1) in, the result the same way out, at its own size;
 * `other` is another open photo (`bench-pictures.ts`'s `otherPhotoOf`),
 * for the layers that read one; `scale` is a preview's (below 1: the
 * picture that much smaller, sizes in pixels with it). A NaN in a result
 * is a value it doesn't hold (`farthest`). Slow; for checks only.
 */

type Props = Record<string, unknown>;
/** A picture as straight RGBA floats, 0–1, and its size. */
export type Floats = { data: Float32Array; width: number; height: number };
type Picture = (
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  other: Floats,
  scale: number,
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

/** The collage of this photo and the others it names (the bench's one other photo): each cell through its rounded shape. */
const collage: Picture = (props, source, width, height, other, scale) => {
  const images: Floats[] = [
    { data: source, width, height },
    ...(props.photos as string[]).map(() => other),
  ];
  const plan = collagePlan(
    images,
    props as Parameters<typeof collagePlan>[1],
    scale,
  );
  const size = {
    width: Math.max(1, Math.round(plan.width)),
    height: Math.max(1, Math.round(plan.height)),
  };
  let out = solid(size.width, size.height, rgbaOf(String(props.background)));
  for (const { box, radius, drawn, image } of plan.cells) {
    let top: Float32Array;
    const picture = image === null ? null : images[image];
    if (picture && drawn) {
      const mesh = meshOf(
        (s, t) => [drawn.x + s * drawn.w, drawn.y + t * drawn.h],
        size,
        null,
      );
      top = mesh
        ? exactMapped(
            picture.data,
            picture.width,
            picture.height,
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

/**
 * The part of a picture in `area` (pixels, reaching past it where it
 * likes: that part is clear), at its own pixels, read between them as the
 * GPU's `partOfPicture` reads it.
 */
function partOf(
  source: Float32Array,
  width: number,
  height: number,
  area: ResizePlan['area'],
): Floats {
  const size = {
    width: Math.max(1, Math.round(area.width)),
    height: Math.max(1, Math.round(area.height)),
  };
  const mesh = meshOf(
    (s, t) => [s * width - area.x, t * height - area.y],
    size,
    null,
  );
  const data = mesh
    ? exactMapped(source, width, height, mesh.points, mesh.cells, size, false)
    : new Float32Array(size.width * size.height * 4);
  return { data, ...size };
}

/**
 * Pixelated: the pixel of `area` nearest each new pixel's middle, edges
 * held. A middle that falls on the line between two pixels (12.8 + 12.5 ×
 * 1.536 is 32) is either one as the GPU's float32 rounds it, so there the
 * reference is NaN.
 */
function nearestOf(
  source: Float32Array,
  width: number,
  height: number,
  { area, width: w, height: h }: ResizePlan,
) {
  const out = new Float32Array(w * h * 4);
  const kx = area.width / w;
  const ky = area.height / h;
  const onLine = (v: number, size: number) => {
    const line = Math.round(v);
    return line > 0 && line < size && Math.abs(v - line) < 1e-4;
  };
  for (let y = 0; y < h; y++) {
    const v = area.y + (y + 0.5) * ky;
    const sy = Math.min(height - 1, Math.max(0, Math.floor(v)));
    for (let x = 0; x < w; x++) {
      const u = area.x + (x + 0.5) * kx;
      if (onLine(v, height) || onLine(u, width)) {
        out.fill(Number.NaN, (y * w + x) * 4, (y * w + x) * 4 + 4);
        continue;
      }
      const sx = Math.min(width - 1, Math.max(0, Math.floor(u)));
      const from = (sy * width + sx) * 4;
      out.set(source.subarray(from, from + 4), (y * w + x) * 4);
    }
  }
  return out;
}

/** `top` (`width` × `height`) at `at` on a `size` canvas over `background`, unscaled. */
function framed(
  top: Float32Array,
  width: number,
  height: number,
  { x, y, ...size }: { x: number; y: number; width: number; height: number },
  background: number[],
) {
  const placed = new Float32Array(size.width * size.height * 4);
  for (let row = 0; row < height; row++) {
    const to = row + y;
    if (to < 0 || to >= size.height) continue;
    for (let col = 0; col < width; col++) {
      const across = col + x;
      if (across < 0 || across >= size.width) continue;
      const from = (row * width + col) * 4;
      placed.set(top.subarray(from, from + 4), (to * size.width + across) * 4);
    }
  }
  return overThrough(
    solid(size.width, size.height, background),
    placed,
    solid(size.width, size.height, [1, 1, 1, 1]),
  );
}

/**
 * Resize as the plan says (`resizePlan`): the part Fill and crop keeps
 * (read between pixels where it starts inside one), through the filter;
 * Fit with padding put on the padding color.
 */
const resize: Picture = (props, source, width, height, _other, scale) => {
  const input = { width, height };
  const p = props as ResizeProps;
  const target = resizeTargetAt(input, p, scale);
  if (!target) return source;
  const plan = resizePlan(input, target, p);
  const { area } = plan;
  const whole =
    area.x === 0 &&
    area.y === 0 &&
    area.width === width &&
    area.height === height;
  const method =
    resizeFilter(p.smoothing, area, plan.width, plan.height) ??
    SMOOTHING_FILTERS[p.smoothing] ??
    (whole ? 'nearest' : null);
  let out: Float32Array;
  if (method) {
    const part = whole
      ? { data: source, width, height }
      : partOf(source, width, height, area);
    out = unit(
      resamplePixels(
        { data: levels(part.data), width: part.width, height: part.height },
        plan.width,
        plan.height,
        method,
        p.reduceNoise,
      ).data,
    );
  } else {
    out = nearestOf(source, width, height, plan);
  }
  if (!plan.canvas) return out;
  return framed(
    out,
    plan.width,
    plan.height,
    plan.canvas,
    rgbaOf(String(p.background)),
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

/** Alpha under which a tilted corner pixel is outside the picture, to fill (`transform/gpu.ts`). */
const OUTSIDE = 250 / 255;

/**
 * A tilt grown with its corners filled from the picture: where a white
 * sheet tilted the same way doesn't reach, `fillEdges` on the tilted
 * picture's bytes (`bytes`: the GPU's, given; else this tilt's own,
 * rounded). The fill is new content made from those bytes, a search over
 * them that a level's difference anywhere may send elsewhere, so the
 * exact fill is found on the very bytes the GPU found it on: its colors
 * and alpha are then held as the rest, the tilt in floats, is.
 */
function filledTilt(
  turn: { data: Float32Array; width: number; height: number },
  angle: number,
  given: Uint8ClampedArray | null = null,
) {
  const size = tiltedSize(turn, angle, 'fill');
  const mesh = meshOf(tiltMap(turn, angle, size), size, null);
  const tilt = (data: Float32Array) =>
    mesh
      ? exactMapped(
          data,
          turn.width,
          turn.height,
          mesh.points,
          mesh.cells,
          size,
          true,
        )
      : new Float32Array(size.width * size.height * 4);
  const grown = tilt(turn.data);
  const sheet = tilt(solid(turn.width, turn.height, [1, 1, 1, 1]));
  const hole = new Uint8Array(size.width * size.height);
  for (let p = 0; p < hole.length; p++) {
    hole[p] = sheet[p * 4 + 3] < OUTSIDE ? 1 : 0;
  }
  const bytes = given ?? Uint8ClampedArray.from(grown, (v) => v * 255);
  const fill = fillEdges({ ...size, data: bytes }, hole).data;
  for (let p = 0; p < hole.length; p++) {
    // On the line between filled and kept, either side may fall either way.
    if (Math.abs(sheet[p * 4 + 3] - OUTSIDE) < 1e-4) {
      grown.fill(Number.NaN, p * 4, p * 4 + 4);
      continue;
    }
    if (!hole[p]) continue;
    for (let c = 0; c < 4; c++) grown[p * 4 + c] = fill[p * 4 + c] / 255;
  }
  return grown;
}

/**
 * Rotate, flip and straighten (Crop, Expand or fill), as the GPU draws a
 * tilt: `drawMesh` bicubic; the corners filled from `fillBytes` when given
 * (`filledTilt`).
 */
export function exactTransform(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  fillBytes: Uint8ClampedArray | null = null,
): Float32Array {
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
  if (props.edges === 'fill') return filledTilt(turn, angle, fillBytes);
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
}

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
      { reach: 1 / Number(props.reach) },
    ),
  );

/**
 * Displace's map: the picture itself (the layer's own input, as under no
 * layer) or another photo, smoothed and stretched to the picture as the
 * GPU stretches it (read between pixels).
 */
export function exactDisplaceLights(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  other: Floats,
  scale: number,
): Float32Array {
  if (props.fit === 'tile') throw new Error('No exact Displace by a tile yet.');
  const read = props.from === 'under' ? { data: source, width, height } : other;
  const smooth = Number(props.smooth) * scale;
  const smoothed =
    smooth > 0
      ? exactBlur(read.data, read.width, read.height, smooth)
      : read.data;
  if (read.width === width && read.height === height) return smoothed;
  const size = { width, height };
  const mesh = meshOf((s, t) => [s * width, t * height], size, null);
  return mesh
    ? exactMapped(
        smoothed,
        read.width,
        read.height,
        mesh.points,
        mesh.cells,
        size,
        false,
      )
    : new Float32Array(width * height * 4);
}

/**
 * The picture displaced by a map's light (`lights`, straight RGBA floats
 * at its size): black where the map shows nothing, as a canvas holds it;
 * centered so its red and green average middle gray when asked.
 */
export function exactDisplacedBy(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  lights: Float32Array,
  scale: number,
): Float32Array {
  const map = levels(lights);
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
      scale,
    ),
  );
}

/** Displace, its map and the move both exact. */
const displace: Picture = (props, source, width, height, other, scale) =>
  exactDisplacedBy(
    props,
    source,
    width,
    height,
    exactDisplaceLights(props, source, width, height, other, scale),
    scale,
  );

/** Lens Correction; Upright measured as both engines measure it, on the picture's bytes. */
/** White paper as a wide lens makes it: up to a stop darker in the corners, redder on one side. */
const BENCH_PAPER: FlatField = {
  name: 'Bench paper',
  across: 4,
  down: 3,
  stops: Array.from({ length: 7 * 6 * 3 }, (_, i) => {
    const at = Math.floor(i / 3);
    const [x, y] = [((at % 7) - 1) / 4, (Math.floor(at / 7) - 1) / 3];
    const dark = 1000 * ((2 * x - 1) ** 2 + (2 * y - 1) ** 2) * 0.5;
    return Math.round(dark + [90 * (x - 0.5), 0, -70 * (x - 0.5)][i % 3]);
  }),
  lies: 1,
};

const lensCorrection: Picture = (props, source, width, height) => {
  const upright = props.upright as Upright;
  const measured =
    upright === 'off'
      ? null
      : upright === 'guided'
        ? guidedUpright(
            guideLines(props.guides as Stroke[]),
            width,
            height,
            Number(props.distortion),
          )
        : measureLines(
            Uint8ClampedArray.from(source, (v) => v * 255),
            width,
            height,
          );
  const data = planesOf(source, true);
  const flat = props.flat as FlatField | null;
  if (flat) {
    flatten(
      data,
      width,
      height,
      flat,
      Number(props.flatLight) / 100,
      Number(props.flatColor) / 100,
      Number(props.flatKnee),
    );
  }
  const corrected = floatsOfPlanes(
    lensCorrect(
      { width, height, data },
      {
        ...(props as Parameters<typeof lensCorrect>[1]),
        upright,
        ...(evensLight(props) ? { profileVignetting: 0 } : {}),
      },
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

/**
 * Trim, the box found on the floats as the GPU finds it (within half a
 * level of 255 is the same, `trimBoxOfFloats`), the picture cut to it.
 */
export const exactTrim: Picture = (props, source, width, height) => {
  const box = trimBoxOfFloats(
    source.slice(),
    width,
    height,
    props.by as TrimBy,
    props as Parameters<typeof trimBoxOfFloats>[4],
  );
  if (!box) return source;
  return framed(
    source,
    width,
    height,
    { ...box, x: -box.x, y: -box.y },
    [0, 0, 0, 0],
  );
};

/** Canvas Size: the picture at its anchor, unscaled, on a canvas of the size asked over its color. */
const canvasSize: Picture = (props, source, width, height, _other, scale) => {
  const w = Math.max(1, Math.round(Number(props.width) * scale));
  const h = Math.max(1, Math.round(Number(props.height) * scale));
  if (w === width && h === height) return source;
  const share = anchorShare(String(props.anchor));
  return framed(
    source,
    width,
    height,
    {
      x: Math.round((w - width) * share.x),
      y: Math.round((h - height) * share.y),
      width: w,
      height: h,
    },
    rgbaOf(String(props.color)),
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
/** Two planes side by side, bent apart. */
const planes = [
  stroke([0.05, 0.1, 0.5, 0.1, 0.5, 0.9, 0.05, 0.9]),
  stroke([0.5, 0.1, 0.95, 0.1, 0.95, 0.9, 0.5, 0.9]),
];
const bent = [
  stroke([0.02, 0.15, 0.5, 0.05, 0.5, 0.95, 0.02, 0.85]),
  stroke([0.5, 0.05, 0.9, 0.2, 0.98, 0.8, 0.5, 0.95]),
];

/**
 * The strokes, pins and planes the main parity gives the layers that do
 * nothing without them (`bench.ts`'s `BENCH_GIVEN`).
 */
export const GEOMETRY_GIVEN: Record<string, Props> = {
  liquify: {
    strokes: [
      stroke([0.3, 0.4, 0.45, 0.45, 0.6, 0.5], { mode: 'push', strength: 60 }),
    ],
  },
  puppet: {
    pins: [
      stroke([0.2, 0.2]),
      stroke([0.8, 0.8]),
      stroke([0.5, 0.5, 0.6, 0.4]),
    ],
  },
  'perspective-warp': { planes: plane, warped },
};

/** Settings tried over the bench's, and the exact result for them. */
export const GEOMETRY_PICTURES: Record<
  string,
  {
    cases: Props[];
    picture: Picture;
    /** The picture the cases work on, made from the bench's (`width` × `height`): the bench's when left out. */
    input?: (source: Float32Array, width: number, height: number) => Floats;
  }
> = {
  canvas: {
    cases: [
      { width: 900, height: 700, anchor: 'top-left', color: '#204060' },
      // Cut on one side, grown on the other, over a see-through color.
      { width: 1000, height: 400, anchor: 'bottom-right', color: '#ff000080' },
      { width: 500, height: 600, anchor: 'center', color: 'transparent' },
    ],
    picture: canvasSize,
  },
  trim: {
    cases: [
      { by: 'clear' },
      { by: 'top-left', bottom: false },
      { by: 'bottom-right', left: false, top: false },
    ],
    picture: exactTrim,
    // The photo with a clear border of a different width on each side.
    input: (source, width, height) => ({
      data: framed(
        source,
        width,
        height,
        { x: 13, y: 7, width: width + 13 + 29, height: height + 7 + 3 },
        [0, 0, 0, 0],
      ),
      width: width + 13 + 29,
      height: height + 7 + 3,
    }),
  },
  border: {
    cases: [{}, { mode: 'aspect', aspect: '4:5', radius: 0, color: '#203040' }],
    picture: border,
  },
  collage: {
    cases: [
      { width: 900, photos: [] },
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
      // Fill and crop: a part starting inside a pixel, through a filter
      // and the nearest pixel.
      { mode: 'exact', width: 300, height: 250, fill: 'cover' },
      {
        mode: 'exact',
        width: 500,
        height: 300,
        fill: 'cover',
        smoothing: 'pixelated',
      },
      // Fit with padding, on a color and on a see-through one.
      {
        mode: 'exact',
        width: 400,
        height: 400,
        fill: 'contain',
        background: '#204060',
      },
      {
        mode: 'exact',
        width: 900,
        height: 500,
        fill: 'contain',
        background: '#ff000080',
        smoothing: 'bicubic',
      },
    ],
    picture: resize,
  },
  transform: {
    cases: [
      {},
      { angle: -7, edges: 'expand', background: '#ffffff' },
      { rotate: 90, flipH: true, angle: 0 },
      { rotate: 270, flipV: true, angle: 3 },
      { angle: 9, edges: 'fill' },
      { rotate: 90, angle: -4, edges: 'fill' },
    ],
    picture: (props, source, width, height) =>
      exactTransform(props, source, width, height),
  },
  'wide-angle': {
    cases: [{}, { correction: 'perspective', scale: 80 }],
    picture: wideAngle,
  },
  'perspective-warp': {
    cases: [
      { planes: plane, warped },
      { planes, warped: bent },
    ],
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
      {
        mode: 'rigid',
        reach: 2,
        pins: [
          stroke([0.1, 0.5]),
          stroke([0.9, 0.5, 0.85, 0.35]),
          stroke([0.5, 0.2, 0.45, 0.3]),
          stroke([0.5, 0.85]),
        ],
      },
    ],
    picture: puppet,
  },
  displace: {
    cases: [
      { from: 'under' },
      { from: 'under', centered: true, edges: 'wrap', smooth: 0 },
      // Another photo, smaller: smoothed, then stretched to the picture.
      { from: 'photo' },
      { from: 'photo', centered: true, smooth: 0, horizontal: -30 },
    ],
    picture: displace,
  },
  'lens-correction': {
    cases: [
      {},
      { purple: 80, green: 0, distortion: -30, rotate: 0 },
      // Upright measured from the picture, each way.
      { upright: 'auto' },
      { upright: 'level', purple: 0, green: 0 },
      { upright: 'vertical', purple: 0, green: 0 },
      { upright: 'full', purple: 0, green: 0, constrain: true },
      // A lens's profile: its distortion, color fringes and vignetting.
      {
        profile: {
          name: 'Bench lens',
          distortion: [0.012, -0.03, 0.004, 0],
          red: [1.0004, 0, 0],
          blue: [0.9996, 0, 0],
          vignetting: [-0.35, 0.08, -0.01, 0.03, -0.02],
        },
        profileDistortion: 100,
        profileVignetting: 100,
        purple: 0,
        green: 0,
      },
      // One off its middle and leaning, as Adobe's model has it; and a fisheye made straight.
      {
        profile: {
          name: 'Bench leaning lens',
          distortion: [0, -0.06, 0, 0.03, 0, -0.005],
          red: [1.0004, 0, 0.0003, 0, -0.0002, 0, 0.0001],
          blue: [0.9996, 0, -0.0003, 0, 0.0002, 0, 0.0001],
          vignetting: [-0.35, 0.08, -0.01],
          middle: [0.02, -0.03],
          lean: [0.003, -0.002],
        },
        profileDistortion: 100,
        profileVignetting: 100,
        purple: 0,
        green: 0,
      },
      {
        profile: {
          name: 'Bench fisheye',
          distortion: [0, 0, 0, 0],
          red: [1, 0, 0],
          blue: [1, 0, 0],
          vignetting: [0, 0, 0],
          fisheye: [0.71, -0.0225, -0.0032],
        },
        profileDistortion: 100,
        purple: 0,
        green: 0,
      },
      // Evened by white paper: the light and the color, and a RAW's before its highlights were rolled off.
      { flat: BENCH_PAPER, flatLight: 100, flatColor: 60, purple: 0, green: 0 },
      {
        flat: BENCH_PAPER,
        flatLight: 80,
        flatColor: 100,
        flatKnee: 0.8,
        purple: 0,
        green: 0,
      },
      // What a wide lens stretched taken back, each way, turned as well.
      { projection: 70, rotate: 3, purple: 0, green: 0 },
      {
        projection: 70,
        projectionKeeps: 'faces',
        rotate: 0,
        purple: 0,
        green: 0,
      },
    ],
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
