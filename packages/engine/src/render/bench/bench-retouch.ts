import type { Stroke } from '../../core/types';
import type { LayerKind } from '../../layers';
import { gpuRenderers } from '../../layers/gpu-renderers';
import { EDGE, FAINT, SEARCH } from '../../layers/heal/reach';
import { cloneSourceMover } from '../../retouch/clone-source';
import { healPatch } from '../../retouch/membrane';
import {
  cropOf,
  filledBox,
  landedBox,
  type PatchSettings,
  patchPlan,
} from '../../retouch/patch-area';
import { inpaintParallel } from '../../retouch/patch-match-parallel';
import {
  boundsOf,
  clipBox,
  type LevelPixels,
  type PixelBox,
  valuesIn,
} from '../../retouch/pixels';
import {
  isFlatPlane,
  type PlaneEdges,
  planeSources,
  readAt,
  sourcesBox,
  sourcesIn,
} from '../../retouch/plane';
import { spotOffset } from '../../retouch/spot';
import { brushPixels, strokeBounds, strokeShift } from '../../retouch/strokes';
import { gpuDevice } from '../gpu/device';
import { gpuMaskOf } from '../gpu/mask';
import { closePicture, floatsOf } from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import type { MaskValues } from '../mask/mask';
import { NO_SETTINGS } from '../state';
import { alphaOf, moved, strokeCoverage } from '../strokes/retouch';
import {
  backgroundOf,
  type CompositeLayers,
  eightBit,
  pictureOfBytes,
  subjectOf,
} from './bench-composite';
import {
  bytesOf,
  layerApart,
  otherPhotoOf,
  pictureOf,
  shownApart,
} from './bench-pictures';

/*
 * Worker only. The retouching layers that copy (the clone stamp, the
 * healing brush, Patch and Content-Aware Move; docs/high-bit-pipeline.md
 * §5 P4) with real strokes and areas: shifted, along a plane, through the
 * Clone Source transform, spot healing that finds its own source, strokes
 * taken back, a cut-out sampling what is under it. `exactRetouches`: what
 * the GPU paints against the same strokes worked out on the CPU in
 * unrounded levels, for `bench.ts`'s `exactLayers`; `parityRetouch`: each
 * step against the 8-bit step as they show (`8-bit kind n`, G3) and how
 * much of the picture it changes (`changed kind n`).
 */

type Props = Record<string, unknown>;

/** A floor seen from above it: the plane copies come along. */
export const FLOOR = {
  planeTop: { x1: 0.25, y1: 0.35, x2: 0.75, y2: 0.35 },
  planeBottom: { x1: 0, y1: 0.95, x2: 1, y2: 0.95 },
};

type Case = { input: 'photo' | 'subject'; under?: boolean; given: Props };

const STROKES = {
  copy: { erase: false, size: 10, soft: 50, points: [0.3, 0.4, 0.5, 0.45] },
  back: { erase: true, size: 5, soft: 0, points: [0.38, 0.42, 0.45, 0.43] },
  dab: { erase: false, size: 6, soft: 30, points: [0.62, 0.55] },
  large: { erase: false, size: 20, soft: 30, points: [0.5, 0.5] },
};

/** Each layer's cases. */
export const RETOUCH_CASES: Record<string, Case[]> = {
  clone: [
    {
      input: 'photo',
      given: {
        strokes: [{ ...STROKES.copy, from: { x: 0.6, y: 0.62 } }, STROKES.back],
      },
    },
    {
      input: 'photo',
      given: {
        ...FLOOR,
        strokes: [{ ...STROKES.copy, from: { x: 0.45, y: 0.8 } }],
      },
    },
    {
      input: 'photo',
      given: {
        strokes: [
          {
            ...STROKES.copy,
            from: { x: 0.7, y: 0.3 },
            fromTransform: { width: 150, height: -100, angle: 30 },
          },
        ],
      },
    },
    {
      input: 'subject',
      under: true,
      given: {
        sample: 'all',
        strokes: [{ ...STROKES.copy, size: 20, from: { x: 0.1, y: 0.15 } }],
      },
    },
  ],
  heal: [
    {
      input: 'photo',
      given: {
        strokes: [{ ...STROKES.copy, from: { x: 0.6, y: 0.62 } }, STROKES.back],
      },
    },
    { input: 'photo', given: { strokes: [STROKES.dab] } },
    {
      input: 'photo',
      given: {
        ...FLOOR,
        strokes: [{ ...STROKES.copy, from: { x: 0.45, y: 0.8 } }],
      },
    },
    { input: 'photo', given: { strokes: [STROKES.large] } },
    // Spots over each other, with a stroke taken back among them.
    {
      input: 'photo',
      given: {
        strokes: [
          STROKES.dab,
          { ...STROKES.dab, points: [0.65, 0.57] },
          { ...STROKES.back, points: [0.6, 0.55, 0.67, 0.56] },
          { ...STROKES.dab, points: [0.63, 0.52] },
        ],
      },
    },
  ],
  patch: [
    {
      input: 'photo',
      given: {
        mask: 'ellipse',
        maskArea: { x: 0.3, y: 0.3, width: 0.2, height: 0.2 },
        maskFeather: 2,
        byX: 20,
      },
    },
    {
      input: 'photo',
      given: {
        mode: 'move',
        mask: 'ellipse',
        maskArea: { x: 0.4, y: 0.35, width: 0.12, height: 0.15 },
        byX: -15,
        byY: 10,
        seed: 3,
      },
    },
    {
      input: 'photo',
      given: {
        mode: 'extend',
        adapt: 'copy',
        mask: 'rect',
        maskArea: { x: 0.2, y: 0.5, width: 0.15, height: 0.2 },
        maskFeather: 3,
        byX: 30,
        byY: -10,
      },
    },
    {
      input: 'photo',
      given: {
        ...FLOOR,
        mask: 'ellipse',
        maskArea: { x: 0.4, y: 0.45, width: 0.15, height: 0.12 },
        byY: 25,
      },
    },
    // Large enough for the GPU's own membrane on every device, at full size.
    {
      input: 'photo',
      given: {
        mask: 'rect',
        maskArea: { x: 0.05, y: 0.2, width: 0.6, height: 0.6 },
        maskFeather: 2,
        byX: 45,
        byY: 0,
      },
    },
    // Past the corner: about 40 % of the area lands on the picture.
    {
      input: 'photo',
      given: {
        mode: 'move',
        mask: 'ellipse',
        maskArea: { x: 0.7, y: 0.65, width: 0.2, height: 0.25 },
        maskFeather: 3,
        byX: 25,
        byY: 20,
        seed: 2,
      },
    },
  ],
};

/** A picture as levels (0–255, unrounded, straight), RGBA row by row. */
const levelsIn = (floats: Float32Array) => floats.map((v) => v * 255);

/** `top` over `bottom`, levels, at `t` and `b` in each. */
function over(
  top: ArrayLike<number>,
  t: number,
  bottom: ArrayLike<number>,
  b: number,
  out: Float32Array,
  o: number,
) {
  const ta = top[t + 3] / 255;
  const ba = bottom[b + 3] / 255;
  const a = ta + ba * (1 - ta);
  if (a <= 0) {
    out.fill(0, o, o + 4);
    return;
  }
  for (let c = 0; c < 3; c++) {
    out[o + c] = (top[t + c] * ta + bottom[b + c] * ba * (1 - ta)) / a;
  }
  out[o + 3] = a * 255;
}

/**
 * `Retouch` worked out on the CPU in unrounded levels, the exact
 * reference: what shows (what was painted over the picture) read in a box
 * or along a plane (`readAt`), and parts painted through an alpha.
 */
export class LevelCanvas {
  readonly painted: Float32Array;

  constructor(
    private readonly shows: Float32Array,
    readonly width: number,
    readonly height: number,
  ) {
    this.painted = new Float32Array(shows.length);
  }

  read(box: PixelBox, withPainted = true): LevelPixels {
    const data = new Float32Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const py = y + box.y;
      if (py < 0 || py >= this.height) continue;
      for (let x = 0; x < box.width; x++) {
        const px = x + box.x;
        if (px < 0 || px >= this.width) continue;
        const p = (py * this.width + px) * 4;
        const o = (y * box.width + x) * 4;
        if (withPainted) over(this.painted, p, this.shows, p, data, o);
        else data.set(this.shows.subarray(p, p + 4), o);
      }
    }
    return { width: box.width, height: box.height, data };
  }

  along(box: PixelBox, sources: Float64Array, withPainted = true) {
    const from = sourcesBox(sources, this.width, this.height);
    return from
      ? readAt(this.read(from, withPainted), from, sources, box)
      : null;
  }

  copied(stroke: Stroke, box: PixelBox, plane: PlaneEdges) {
    const flat = isFlatPlane(plane);
    const turned = flat
      ? cloneSourceMover(stroke, this.width, this.height)
      : null;
    if (flat && !turned) {
      const shift = strokeShift(stroke, this.width, this.height);
      return shift ? this.read(moved(box, shift)) : null;
    }
    const sources = turned
      ? sourcesIn(box, turned)
      : planeSources(stroke, plane, box, this.width, this.height);
    return sources ? this.along(box, sources) : null;
  }

  /** `part` painted through `alpha` (0–255), or what was painted taken back under it. */
  paint(box: PixelBox, part: LevelPixels | null, alpha: ArrayLike<number>) {
    const top = new Float32Array(4);
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const i = y * box.width + x;
        const p = ((y + box.y) * this.width + x + box.x) * 4;
        const c = alpha[i] / 255;
        if (!part) {
          this.painted[p + 3] *= 1 - c;
          continue;
        }
        top.set(part.data.subarray(i * 4, i * 4 + 4));
        top[3] *= c;
        over(top, 0, this.painted, p, this.painted, p);
      }
    }
  }
}

/** A brush's coverage alpha (0–255) in its box, as both engines paint through it. */
function coverageOf(
  stroke: Stroke,
  box: PixelBox,
  width: number,
  height: number,
) {
  const canvas = strokeCoverage(stroke, box, width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const { data } = context.getImageData(0, 0, box.width, box.height);
  return {
    canvas,
    alpha: Uint8Array.from(
      { length: box.width * box.height },
      (_, i) => data[i * 4 + 3],
    ),
  };
}

const boxOf = (stroke: Stroke, width: number, height: number, margin = 0) =>
  clipBox(strokeBounds(stroke, width, height, margin), width, height);

const planeOf = (props: Props) => ({
  top: props.planeTop as PlaneEdges['top'],
  bottom: props.planeBottom as PlaneEdges['bottom'],
});

/** The exact clone stamp. */
function exactClone(props: Props, canvas: LevelCanvas) {
  const { width, height } = canvas;
  for (const stroke of props.strokes as Stroke[]) {
    const box = boxOf(stroke, width, height);
    if (!box) continue;
    const { alpha } = coverageOf(stroke, box, width, height);
    if (stroke.erase) canvas.paint(box, null, alpha);
    else {
      const copied = canvas.copied(stroke, box, planeOf(props));
      if (copied) canvas.paint(box, copied, alpha);
    }
  }
}

/** The exact healing brush. */
function exactHeal(props: Props, canvas: LevelCanvas) {
  const { width, height } = canvas;
  for (const stroke of props.strokes as Stroke[]) {
    const box = boxOf(stroke, width, height, EDGE);
    if (!box) continue;
    const brush = coverageOf(stroke, box, width, height);
    if (stroke.erase) {
      canvas.paint(box, null, brush.alpha);
      continue;
    }
    const hole = alphaOf(brush.canvas, FAINT);
    let source = canvas.copied(stroke, box, planeOf(props));
    if (!source) {
      const size = Math.max(1, brushPixels(stroke, width, height));
      const room = Math.ceil(size * SEARCH);
      const area = clipBox(
        {
          x: box.x - room,
          y: box.y - room,
          width: box.width + 2 * room,
          height: box.height + 2 * room,
        },
        width,
        height,
      );
      if (!area) continue;
      const around = new Uint8Array(area.width * area.height);
      for (let y = 0; y < box.height; y++) {
        const row = (y + box.y - area.y) * area.width + (box.x - area.x);
        around.set(hole.subarray(y * box.width, (y + 1) * box.width), row);
      }
      const shift = spotOffset(canvas.read(area), around, size);
      if (!shift) continue;
      source = canvas.read(moved(box, shift));
    }
    canvas.paint(box, healPatch(canvas.read(box), source, hole), brush.alpha);
  }
}

/**
 * The texture fill of `area` of the picture (0–1 floats, `width` wide) by
 * the GPU's parallel fill's reference, on the picture's very floats.
 */
function textureFill(
  floats: Float32Array,
  width: number,
  area: { x: number; y: number; width: number; height: number },
  own: Uint8Array,
  seed: number,
  avoid?: Uint8Array,
): Float32Array {
  const crop = new Float32Array(area.width * area.height * 4);
  for (let y = 0; y < area.height; y++) {
    const from = ((y + area.y) * width + area.x) * 4;
    crop.set(floats.subarray(from, from + area.width * 4), y * area.width * 4);
  }
  return inpaintParallel(crop, area.width, area.height, own, { seed, avoid });
}

/** `textureFill` as levels. */
export const exactTextureFill = (
  ...[floats, width, area, ...how]: Parameters<typeof textureFill>
): LevelPixels => ({
  width: area.width,
  height: area.height,
  data: levelsIn(textureFill(floats, width, area, ...how)),
});

/**
 * The exact Patch, on the area the GPU's mask gives (the mask has its own
 * checks): planned over the whole picture (`patchPlan`), where the GPU
 * plans in the area's own box; filled where it was moved from by the
 * parallel fill from the picture's very `floats`. Gives that fill's floats
 * where they show as they are (the area all in, nothing landed on them),
 * NaN elsewhere.
 */
function exactPatch(
  props: Props,
  canvas: LevelCanvas,
  area: Float32Array,
  floats: Float32Array,
) {
  const { width, height } = canvas;
  const settings = props as unknown as PatchSettings;
  const { landing, take, mover } = patchPlan(area, width, height, settings);
  const moving = props.mode === 'move' && filledBox(area, width, height);
  const bare = new Float32Array(floats.length).fill(Number.NaN);
  if (moving) {
    const { hole, box } = moving;
    const own = cropOf(hole, width, box);
    const seed = Number(props.seed);
    const filled = textureFill(floats, width, box, own, seed);
    // Only the hole's own box, as the GPU's fill gives it.
    const bounds = boundsOf(hole, width, height) ?? box;
    const drawn = { box: bounds, values: cropOf(area, width, bounds) };
    canvas.paint(
      box,
      { width: box.width, height: box.height, data: levelsIn(filled) },
      valuesIn(drawn, box),
    );
    for (let i = 0; i < own.length; i++) {
      const x = (i % box.width) + box.x;
      const p = (Math.floor(i / box.width) + box.y) * width + x;
      if (area[p] < 255) continue;
      bare.set(filled.subarray(i * 4, i * 4 + 4), p * 4);
    }
  }
  const landed = landedBox(landing, width, height);
  if (!landed) return bare;
  const { hole, box } = landed;
  for (let y = box.y; y < box.y + box.height; y++) {
    const row = y * width + box.x;
    bare.fill(Number.NaN, row * 4, (row + box.width) * 4);
  }
  const source = (mover
    ? canvas.along(box, sourcesIn(box, mover), false)
    : canvas.read(
        { ...box, x: box.x + take.dx, y: box.y + take.dy },
        false,
      )) ?? {
    width: box.width,
    height: box.height,
    data: new Float32Array(box.width * box.height * 4),
  };
  const made =
    props.adapt === 'copy'
      ? source
      : healPatch(canvas.read(box), source, cropOf(hole, width, box));
  canvas.paint(box, made, cropOf(landing, width, box));
  return bare;
}

/** How many of `bare`'s floats (`exactPatch`) `made` has other bits for. */
function bitsApart(made: Float32Array, bare: Float32Array) {
  const [a, b] = [made, bare].map((of) => new Uint32Array(of.buffer));
  let count = 0;
  for (let i = 0; i < bare.length; i++) {
    if (!Number.isNaN(bare[i]) && a[i] !== b[i]) count++;
  }
  return count;
}

/** The bench's pictures at `width` × `height`, as bitmaps and on the GPU. */
function picturesOf(device: GPUDevice, width: number, height: number) {
  const bitmaps = {
    photo: pictureOf(width, height),
    subject: subjectOf(width, height),
    under: backgroundOf(width, height, 'clean'),
  };
  const pictures = {
    photo: pictureOfBytes(device, bitmaps.photo),
    subject: pictureOfBytes(device, bitmaps.subject),
    under: pictureOfBytes(device, bitmaps.under),
  };
  const close = () => {
    for (const picture of Object.values(pictures))
      closePicture(device, picture);
    bitmaps.subject.close();
    bitmaps.under.close();
  };
  const contextOf = (entry: Case, scale: number): GpuContext => ({
    ...NO_SETTINGS,
    device,
    scale,
    status: () => {},
    photo: () => null,
    under: entry.under ? pictures.under : null,
  });
  return { bitmaps, pictures, close, contextOf };
}

/**
 * Each case's GPU picture (what the layer paints, before it is laid over
 * its input) against the same strokes worked out on the CPU in unrounded
 * levels (`LevelCanvas`), as they show, at full size (`kind n`) and as a
 * preview (`kind n at half`), in levels of 255; where a move filled, the
 * floats whose bits are not the parallel fill's (`kind n, its fill`).
 */
export async function exactRetouches(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  for (const scale of [1, 0.5]) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const at = scale === 1 ? '' : ' at half';
    const { pictures, close, contextOf } = picturesOf(device, w, h);
    try {
      for (const [kind, cases] of Object.entries(RETOUCH_CASES)) {
        const render = gpuRenderers[kind as LayerKind];
        if (!render) throw new Error(`"${kind}" has no GPU renderer yet.`);
        for (const [n, entry] of cases.entries()) {
          const props = layers.props(kind, entry.given);
          const input = pictures[entry.input];
          const made = await render(
            input,
            props as never,
            contextOf(entry, scale),
          );
          const floats = await floatsOf(device, made);
          if (made !== input) closePicture(device, made);
          let shows = levelsIn(await floatsOf(device, input));
          if (props.sample === 'all' && entry.under) {
            const under = levelsIn(await floatsOf(device, pictures.under));
            const both = new Float32Array(shows.length);
            for (let i = 0; i < shows.length; i += 4)
              over(shows, i, under, i, both, i);
            shows = both;
          }
          const canvas = new LevelCanvas(shows, w, h);
          if (kind === 'clone') exactClone(props, canvas);
          else if (kind === 'heal') exactHeal(props, canvas);
          else {
            const mask = await gpuMaskOf(
              device,
              props as unknown as MaskValues,
              input,
              () => {},
            );
            const area = new Float32Array(w * h);
            if (mask) {
              const alpha = await floatsOf(device, mask);
              closePicture(device, mask);
              for (let i = 0; i < area.length; i++)
                area[i] = alpha[i * 4 + 3] * 255;
            }
            const bare = exactPatch(
              props,
              canvas,
              area,
              await floatsOf(device, input),
            );
            if (!bare.every(Number.isNaN)) {
              out[`${kind} ${n}${at}, its fill`] = bitsApart(floats, bare);
            }
          }
          out[`${kind} ${n}${at}`] = shownApart(
            floats,
            canvas.painted.map((v) => v / 255),
          );
        }
      }
    } finally {
      close();
    }
  }
  return out;
}

/** Each case's step against the 8-bit step as they show (`8-bit kind n`, G3). */
export async function parityRetouch(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const { bitmaps, pictures, close, contextOf } = picturesOf(
    device,
    width,
    height,
  );
  const inputBytes = {
    photo: bytesOf(bitmaps.photo),
    subject: bytesOf(bitmaps.subject),
  };
  const out: Record<string, number> = {};
  try {
    for (const [kind, cases] of Object.entries(RETOUCH_CASES)) {
      for (const [n, entry] of cases.entries()) {
        const layer = layers.layer(kind, entry.given);
        if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
        const input = pictures[entry.input];
        const shown = await layer(input, contextOf(entry, 1));
        const gpu = await floatsOf(device, shown);
        if (shown !== input) closePicture(device, shown);
        const bytes = await eightBit(
          kind,
          layers.props(kind, entry.given),
          bitmaps[entry.input],
          otherPhotoOf(width, height),
          entry.under ? bitmaps.under : null,
        );
        out[`8-bit ${kind} ${n}`] = layerApart(bytes, gpu).max;
        // How much of the picture the case changes: never nothing.
        let changed = 0;
        for (let i = 0; i < bytes.length; i += 4) {
          if (Math.abs(gpu[i] - inputBytes[entry.input][i] / 255) > 1 / 255) {
            changed++;
          }
        }
        out[`changed ${kind} ${n}`] = changed / (bytes.length / 4);
      }
    }
  } finally {
    close();
  }
  return out;
}
