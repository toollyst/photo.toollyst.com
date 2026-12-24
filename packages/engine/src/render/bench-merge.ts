import { boxBlur } from '../core/box-blur';
import { resamplePixels } from '../core/resample-filter';
import { memoryDisk } from '../core/spill-plane';
import type { LayerKind } from '../layers';
import { gpuRenderers } from '../layers/gpu-renderers';
import { panoramaTiles } from '../layers/panorama/gpu';
import { MATCH_SIDE } from '../layers/panorama/match';
import { ALIGN_SIDE, scaled } from '../layers/stack/align-size';
import { gpuStack, grayAt } from '../layers/stack/gpu';
import { mergeOn } from '../layers/stack/merge-gpu';
import { inpaintParallel } from '../retouch/patch-match-parallel';
import type { LevelPixels } from '../retouch/pixels';
import { alignAffine, IDENTITY, type Warp, warpLayer } from '../stack/align';
import { boundaryWarp, cropToFilled } from '../stack/boundary-warp';
import { CLEAR_ALPHA, filledInPieces } from '../stack/fill-edges';
import {
  exposureFusion,
  focusStack,
  grayOf as grayOfLayer,
  type StackMode,
  stackPixels,
} from '../stack/merge';
import {
  grayOf,
  likeData,
  type PanoramaLayout,
  type Pixels,
  planPanorama,
  type StitchPixels,
  scalePlan,
  stitch,
} from '../stack/panorama';
import type { Layer } from '../stack/pyramid';
import { brightPicture } from './bench-bright';
import {
  type CompositeLayers,
  eightBit,
  pictureOfBytes,
} from './bench-composite';
import {
  farthest,
  layerApart,
  OTHER_PHOTO,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { createCanvas } from './canvas';
import { gridOfPicture, rowsInMemory } from './gpu/bands';
import { gpuDevice } from './gpu/device';
import { otherOfPicture } from './gpu/other-photo';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
  pictureOfFloats,
} from './gpu/picture';
import type { GpuContext } from './gpu/renderer';
import { sizedPicture } from './gpu/resample-filter';
import { closeTiled, floatsOfTiled } from './gpu/tiles';
import { keepMemoryBudget, memoryBudget } from './memory-budget';
import { keepScratch, type Scratch, scratchNow } from './scratch';
import { NO_SETTINGS } from './state';

/*
 * Worker only. The layers that merge shots (Merge photos, Panorama;
 * docs/high-bit-pipeline.md §5 P4): each in a few settings, this photo
 * with one other shot of it (moved and darker, blurred, or the scene
 * further along; at this size, or smaller: `… small`). `exactMerges`: the GPU result
 * against the same solvers (`stack/`) run on the CPU on the shots'
 * floats, sized by Photoshop's bicubic (`resamplePixels`) as the GPU
 * sizes them (`kind n`, and as a preview `kind n at half`), for
 * `bench.ts`'s `exactLayers`. `parityMerge`: the step against the 8-bit
 * step as they show (`8-bit kind n`, G3; `8-bit sized kind n` where the
 * other shot is smaller, which the 8-bit engine sizes by the canvas's own
 * smoothing, not bicubic), and on shots past 0–1: none NaN
 * (`bright kind n nonfinite`), light past white kept (`bright kind n
 * most`, the brightest level) and the GPU against the CPU there (`exact
 * bright kind n`); and each made past a budget far too small for it, a
 * band at a time through a scratch in memory, against it made in memory
 * (`spilledApart`).
 */

export type Props = Record<string, unknown>;

type Size = { width: number; height: number };

/** A shot as straight RGBA floats, 0–1, row by row. */
export type Floats = { data: Float32Array; width: number; height: number };

type Shot =
  | 'moved'
  | 'moved small'
  | 'blurred'
  | 'along'
  | 'along small'
  | 'turned';

type Case = { kind: 'stack' | 'panorama'; other: Shot; given: Props };

const CASES: Case[] = [
  { kind: 'stack', other: 'moved', given: { mode: 'hdr' } },
  { kind: 'stack', other: 'moved', given: { mode: 'median' } },
  { kind: 'stack', other: 'blurred', given: { mode: 'focus', align: false } },
  { kind: 'stack', other: 'moved', given: { mode: 'mean', align: false } },
  { kind: 'stack', other: 'moved', given: { mode: 'lighten' } },
  { kind: 'stack', other: 'moved small', given: { mode: 'mean' } },
  { kind: 'panorama', other: 'along', given: {} },
  { kind: 'panorama', other: 'along', given: { blend: false, crop: true } },
  { kind: 'panorama', other: 'along small', given: {} },
  { kind: 'panorama', other: 'along', given: { boundaryWarp: 100 } },
  { kind: 'panorama', other: 'along', given: { fillEdges: true } },
  { kind: 'panorama', other: 'along', given: { layout: 'cylindrical' } },
  {
    kind: 'panorama',
    other: 'along',
    given: { layout: 'reposition', crop: true },
  },
  // A turned camera's shots, about 8 % clear round them (`turnedOf`): the
  // cuts above leave nothing clear, so nothing to warp or fill.
  ...[
    { boundaryWarp: 60 },
    { boundaryWarp: 100 },
    { boundaryWarp: 60, crop: true },
    { fillEdges: true },
    { boundaryWarp: 50, fillEdges: true },
  ].map(
    (given): Case => ({
      kind: 'panorama',
      other: 'turned',
      given: { layout: 'cylindrical', ...given },
    }),
  ),
];

/** This photo in a case: the bench's, or a panorama's first shot. */
const firstOf = ({ kind, other }: Case) => {
  if (kind === 'stack') return 'photo';
  return other === 'turned' ? 'turned first' : 'first';
};

/**
 * The wide scene a panorama's shots are cut from: 1.6 photos across, the
 * bench's photo with boxes all over it (corners to match the shots on),
 * the same every run. The caller closes it.
 */
function sceneOf(width: number, height: number): ImageBitmap {
  const w = Math.round(width * 1.6);
  const [canvas, context] = createCanvas(w, height);
  context.drawImage(pictureOf(w, height), 0, 0);
  let seed = 11;
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const side = Math.max(4, height / 12);
  for (let k = 0; k < (w * height) / 900; k++) {
    const v = Math.round(30 + next() * 200);
    context.fillStyle = `rgb(${v} ${Math.round(v * (0.6 + next() * 0.6))} ${Math.round(255 - v * next())})`;
    context.fillRect(
      Math.floor(next() * w),
      Math.floor(next() * height),
      Math.ceil(2 + next() * side),
      Math.ceil(2 + next() * side),
    );
  }
  return canvas.transferToImageBitmap();
}

/** `bitmap`'s part from `x`, `width` × its height, drawn at `w` × `h`. */
function cutOf(
  bitmap: ImageBitmap,
  x: number,
  width: number,
  w = width,
  h = bitmap.height,
): ImageBitmap {
  const [canvas, context] = createCanvas(w, h);
  context.drawImage(bitmap, x, 0, width, bitmap.height, 0, 0, w, h);
  return canvas.transferToImageBitmap();
}

/** One of a panorama's two shots, a photo's width of the scene each: its first, or its last. */
export function panoramaShot(
  width: number,
  height: number,
  last: boolean,
): ImageBitmap {
  const scene = sceneOf(width, height);
  const shot = cutOf(scene, last ? scene.width - width : 0, width);
  scene.close();
  return shot;
}

/**
 * How the turned camera's two shots are taken: the lens's focal length and
 * how far it turns between them (along the cylinder round it), in photo
 * widths, and how much lower the second is, in photo heights, as a hand
 * holds it.
 */
const TURNED = { focal: 0.8, turn: 0.46, drop: 0.05 };

/**
 * One of two shots, `width` wide, of a camera turned where it stands
 * (`TURNED`), `scene` on the cylinder round it: the first, or the last.
 * Wrapped back round the cylinder their edges bow, so the panorama has
 * clear round it, about 8 %: something to warp and to fill (the scene's
 * own cuts, `panoramaShot`, leave none).
 */
function turnedOf<T extends StitchPixels>(
  scene: T,
  width: number,
  last: boolean,
): T {
  const { height } = scene;
  const focal = TURNED.focal * width;
  const middle = scene.width / 2 + (last ? 0.5 : -0.5) * TURNED.turn * width;
  const level = height / 2 + (last ? TURNED.drop * height : 0);
  const data = likeData(scene, width * height * 4);
  const within = (v: number, most: number) =>
    Math.max(0, Math.min(most - 1, Math.round(v - 0.5)));
  for (let x = 0; x < width; x++) {
    const turn = Math.atan((x + 0.5 - width / 2) / focal);
    const u = within(middle + focal * turn, scene.width);
    for (let y = 0; y < height; y++) {
      const v = within(level + (y + 0.5 - height / 2) * Math.cos(turn), height);
      const from = (v * scene.width + u) * 4;
      const to = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) data[to + c] = scene.data[from + c];
    }
  }
  return { data, width, height } as T;
}

/** The scene's own pixels. */
function scenePixels(width: number, height: number): Pixels {
  const scene = sceneOf(width, height);
  const [, context] = createCanvas(scene.width, height);
  context.drawImage(scene, 0, 0);
  const { data } = context.getImageData(0, 0, scene.width, height);
  const pixels = { data, width: scene.width, height };
  scene.close();
  return pixels;
}

/** One of a turned camera's two shots of the scene (`turnedOf`): its first, or its last. */
export function turnedShot(
  width: number,
  height: number,
  last: boolean,
): ImageBitmap {
  const { data } = turnedOf(scenePixels(width, height), width, last);
  const [canvas, context] = createCanvas(width, height);
  const image = context.createImageData(width, height);
  image.data.set(data);
  context.putImageData(image, 0, 0);
  return canvas.transferToImageBitmap();
}

/**
 * The shots each case merges, `width` × `height` this photo: for Merge
 * photos the bench's photo, and it moved 3 px across and 2 down (its own
 * edge under it) and darker, or blurred; for Panorama the scene's first
 * photo's width, and its last, at this height or at three quarters of it,
 * and a turned camera's two.
 */
function shotsOf(width: number, height: number) {
  // A copy of the bench's kept photo: the scene's own may push it out.
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  const photo = canvas.transferToImageBitmap();
  context.drawImage(photo, 0, 0);
  context.drawImage(photo, 3, 2);
  const moved = context.getImageData(0, 0, width, height);
  for (let i = 0; i < moved.data.length; i++) {
    if (i % 4 !== 3) moved.data[i] *= 0.55;
  }
  context.putImageData(moved, 0, 0);
  const movedShot = canvas.transferToImageBitmap();
  const [smaller, small] = createCanvas(
    Math.round(width * 0.75),
    Math.round(height * 0.75),
  );
  small.drawImage(movedShot, 0, 0, smaller.width, smaller.height);
  context.drawImage(photo, 0, 0);
  const soft = context.getImageData(0, 0, width, height);
  boxBlur(soft.data, width, height, 2);
  context.putImageData(soft, 0, 0);
  const blurred = canvas.transferToImageBitmap();
  const scene = sceneOf(width, height);
  const start = scene.width - width;
  const bitmaps = {
    photo,
    first: cutOf(scene, 0, width),
    moved: movedShot,
    'moved small': smaller.transferToImageBitmap(),
    blurred,
    along: cutOf(scene, start, width),
    'along small': cutOf(
      scene,
      start,
      width,
      Math.round(width * 0.75),
      Math.round(height * 0.75),
    ),
    'turned first': turnedShot(width, height, false),
    turned: turnedShot(width, height, true),
  };
  scene.close();
  const close = () => {
    for (const bitmap of Object.values(bitmaps)) bitmap.close();
  };
  return { bitmaps, close };
}

/** `shot` at `w` × `h` as the GPU sizes it: Photoshop's bicubic, or itself. */
function sizedOf(shot: Floats, w: number, h: number): Floats {
  return shot.width === w && shot.height === h
    ? shot
    : resamplePixels(shot, w, h, 'bicubic');
}

/** `shot` at `w` × `h` as RGB floats. */
function layerOf(shot: Floats, w: number, h: number): Layer {
  const { data } = sizedOf(shot, w, h);
  const out = new Float32Array(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    out[p * 3] = data[p * 4];
    out[p * 3 + 1] = data[p * 4 + 1];
    out[p * 3 + 2] = data[p * 4 + 2];
  }
  return { width: w, height: h, channels: 3, data: out };
}

/** `shot` at `w` × `h` as levels. */
function levelsOf(shot: Floats, w: number, h: number): Floats {
  const sized = sizedOf(shot, w, h);
  return { ...sized, data: sized.data.map((v) => v * 255) };
}

/** Merge photos worked out on the CPU, as the GPU layer runs it. */
function exactStack(props: Props, input: Floats, other: Floats): Float32Array {
  const { width, height } = input;
  const images = [layerOf(input, width, height)];
  const covered: Uint8Array[] = [new Uint8Array(width * height).fill(1)];
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  const image = layerOf(other, width, height);
  if (props.align) {
    const warp = alignAffine(
      grayOfLayer(layerOf(input, sw, sh)),
      grayOfLayer(layerOf(other, sw, sh)),
      sw,
      sh,
    );
    const lined = warpLayer(
      image,
      warp === IDENTITY ? warp : scaled(warp, width / sw),
    );
    images.push(lined.image);
    covered.push(lined.covered);
  } else {
    images.push(image);
    covered.push(covered[0]);
  }
  const mode = String(props.mode);
  const merged =
    mode === 'hdr'
      ? exposureFusion(images, covered)
      : mode === 'focus'
        ? focusStack(images, covered)
        : stackPixels(images, mode as StackMode, covered);
  const out = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    out.set(merged.data.subarray(p * 3, p * 3 + 3), p * 4);
    out[p * 4 + 3] = 1;
  }
  return out;
}

/** The parallel fill's reference on `area` (0–1 floats), as the GPU's Fill Edges runs it. */
export const parallelFill = (
  { data, width, height }: LevelPixels,
  hole: Uint8Array,
) => inpaintParallel(data, width, height, hole, { seed: 1 });

/** Whether a picture's pixel `p` is clear for Fill Edges. */
export const isClear = (data: Float32Array, p: number) =>
  data[p * 4 + 3] < CLEAR_ALPHA;

/**
 * Panorama worked out on the CPU, as the GPU layer runs it (at its own
 * size); with its size. What Fill Edges makes is new content, a search a
 * difference anywhere may send elsewhere, so it is found on the very
 * floats the GPU found it on (`unfilled`), and the picture round it held
 * as the rest is.
 */
function exactPanorama(
  props: Props,
  input: Floats,
  other: Floats,
  unfilled: Floats | null,
): Floats {
  const shots = [input, other].map((shot) => ({
    shot,
    width: Math.round((shot.width * input.height) / shot.height),
    height: input.height,
  }));
  const widest = Math.max(input.height, ...shots.map(({ width }) => width));
  const small = Math.min(1, MATCH_SIDE / widest);
  const plan = planPanorama(
    shots.map(({ shot, width, height }) =>
      grayOf(
        levelsOf(
          shot,
          Math.max(8, Math.round(width * small)),
          Math.max(8, Math.round(height * small)),
        ),
      ),
    ),
    String(props.layout) as PanoramaLayout,
  );
  const full = scalePlan(plan, 1 / small);
  const warp = Number(props.boundaryWarp) / 100;
  let out = stitch(
    shots.map(({ shot, width, height }) => levelsOf(shot, width, height)),
    full,
    {
      blend: Boolean(props.blend),
      crop: Boolean(props.crop) && !warp && !props.fillEdges,
    },
  );
  if (warp) out = boundaryWarp(out, warp);
  if (props.crop && warp && !unfilled) out = cropToFilled(out);
  const data = out.data.map((v) => v / 255);
  if (unfilled && !sizeApart(unfilled, out)) {
    const filled = filledInPieces(unfilled, parallelFill);
    for (let p = 0; p < data.length / 4; p++) {
      if (isClear(unfilled.data, p)) {
        data.set(filled.subarray(p * 4, p * 4 + 4), p * 4);
      }
      data[p * 4 + 3] = 1;
    }
  }
  return { ...out, data };
}

/** A case's exact result, worked out from its shots' floats (and what the GPU filled, `unfilledOf`). */
function exactOf(
  { kind }: Case,
  props: Props,
  input: Floats,
  other: Floats,
  unfilled: Floats | null,
): Floats {
  return kind === 'stack'
    ? { ...input, data: exactStack(props, input, other) }
    : exactPanorama(props, input, other, unfilled);
}

/** A picture's floats with its size. */
async function floatsWith(
  device: GPUDevice,
  picture: Picture,
): Promise<Floats> {
  return {
    data: await floatsOf(device, picture),
    width: picture.width,
    height: picture.height,
  };
}

export const contextOf = (
  device: GPUDevice,
  other: Picture,
  scale: number,
): GpuContext => ({
  ...NO_SETTINGS,
  device,
  scale,
  status: () => {},
  photo: (id) => (id === OTHER_PHOTO ? otherOfPicture(device, other) : null),
  under: null,
});

/** `case`'s GPU picture for `input` and `other`, as floats with its size. */
async function rendered(
  device: GPUDevice,
  entry: Case,
  props: Props,
  input: Picture,
  other: Picture,
  scale: number,
  /** The other photo read back a band at a time, as one on the scratch is, never bound as it is. */
  read = false,
): Promise<Floats> {
  const render = gpuRenderers[entry.kind as LayerKind];
  if (!render) throw new Error(`"${entry.kind}" has no GPU renderer yet.`);
  const context = contextOf(device, other, scale);
  const made = await render(
    input,
    props as never,
    read
      ? {
          ...context,
          photo: (id) => {
            const photo = context.photo(id);
            return photo && { ...photo, onGpu: async () => null };
          },
        }
      : context,
  );
  const out = await floatsWith(device, made);
  if (made !== input) closePicture(device, made);
  return out;
}

/** What a case's Fill Edges is given, as the GPU has it: the same panorama with nothing filled; null for one that fills none. */
const unfilledOf = async (
  device: GPUDevice,
  entry: Case,
  props: Props,
  input: Picture,
  other: Picture,
  scale: number,
) =>
  props.fillEdges
    ? rendered(
        device,
        entry,
        { ...props, fillEdges: false, crop: false },
        input,
        other,
        scale,
      )
    : null;

/** The share of a picture that is clear. */
export function emptyOf({ data }: Floats): number {
  let clear = 0;
  for (let p = 0; p < data.length / 4; p++) if (isClear(data, p)) clear++;
  return clear / (data.length / 4);
}

/**
 * The share clear in what a turned camera's case warps or fills
 * (`empty panorama n`): none, and its code would have nothing to do.
 */
async function emptyGiven(
  device: GPUDevice,
  entry: Case,
  n: number,
  props: Props,
  input: Picture,
  other: Picture,
  scale: number,
  unfilled: Floats | null,
): Promise<Record<string, number>> {
  if (entry.other !== 'turned') return {};
  const given =
    unfilled ??
    (await rendered(
      device,
      entry,
      { ...props, boundaryWarp: 0, crop: false },
      input,
      other,
      scale,
    ));
  const at = scale === 1 ? '' : ' at half';
  return { [`empty panorama ${n}${at}`]: emptyOf(given) };
}

/** The two pictures differ in size: a size each case has to agree on. */
const sizeApart = (a: Size, b: Size) =>
  a.width !== b.width || a.height !== b.height;

/**
 * Each case's GPU picture against the solvers run on the CPU on its
 * shots' floats, as they show, at full size (`kind n`) and as a preview
 * (`kind n at half`: half the size at scale 0.5), in levels of 255; a
 * size apart is a NaN.
 */
export async function exactMerges(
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
    const { bitmaps, close } = shotsOf(w, h);
    const pictures = Object.fromEntries(
      Object.entries(bitmaps).map(([name, b]) => [
        name,
        pictureOfBytes(device, b),
      ]),
    ) as Record<keyof typeof bitmaps, Picture>;
    try {
      const counts = { stack: 0, panorama: 0 };
      for (const entry of CASES) {
        const n = counts[entry.kind]++;
        const props = layers.props(entry.kind, {
          photos: [OTHER_PHOTO],
          ...entry.given,
        });
        const input = pictures[firstOf(entry)];
        const other = pictures[entry.other];
        const gpu = await rendered(device, entry, props, input, other, scale);
        const unfilled = await unfilledOf(
          device,
          entry,
          props,
          input,
          other,
          scale,
        );
        const exact = exactOf(
          entry,
          props,
          await floatsWith(device, input),
          await floatsWith(device, other),
          unfilled,
        );
        Object.assign(
          out,
          await emptyGiven(
            device,
            entry,
            n,
            props,
            input,
            other,
            scale,
            unfilled,
          ),
        );
        out[`${entry.kind} ${n}${at}`] = sizeApart(gpu, exact)
          ? Number.NaN
          : shownApart(gpu.data, exact.data);
      }
    } finally {
      for (const picture of Object.values(pictures))
        closePicture(device, picture);
      close();
    }
  }
  return out;
}

/**
 * The shots a pixel's median takes each way on the GPU: by the network's
 * reach, by bits a workgroup's pixels together (as many as its memory
 * holds and fewer), and past that a pixel alone.
 */
const MANY = [40, 81, 160, 301, 1342, 1400];

/**
 * The median of many shots on the GPU against `stackPixels` on their
 * floats (`stack many n`): the pixels whose float bits differ, each way a
 * pixel's middle ones are found (`MANY`), on shots with values shared,
 * below black and past white; and again with each shot but the first
 * moved by whole pixels, so each pixel's count of shots that cover it
 * differs, odd, even and one (`stack many moved n`).
 */
export async function exactManyMedians(
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const w = 40;
  const h = 24;
  const out: Record<string, number> = {};
  for (const [n, count] of MANY.entries()) {
    let seed = 7 + count;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const shots: Floats[] = Array.from({ length: count }, () => {
      const data = new Float32Array(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        for (let c = 0; c < 3; c++) {
          data[p * 4 + c] = Math.round(next() * 48) / 32 - 0.25;
        }
        data[p * 4 + 3] = 1;
      }
      return { data, width: w, height: h };
    });
    const pictures = shots.map(({ data }) =>
      pictureOfFloats(device, w, h, data),
    );
    try {
      const ids = pictures.slice(1).map((_, k) => `many ${k}`);
      const props = layers.props('stack', {
        photos: ids,
        mode: 'median',
        align: false,
      });
      const made = await gpuStack(pictures[0], props as never, {
        ...NO_SETTINGS,
        device,
        scale: 1,
        status: () => {},
        photo: (id) => {
          const picture = pictures[ids.indexOf(id) + 1];
          return picture ? otherOfPicture(device, picture) : null;
        },
        under: null,
      });
      const gpu = await floatsOf(device, made);
      if (made !== pictures[0]) closePicture(device, made);
      const exact = stackPixels(
        shots.map((shot) => layerOf(shot, w, h)),
        'median',
      ).data;
      const bits = new Uint32Array(gpu.buffer);
      const want = new Uint32Array(exact.buffer);
      let apart = 0;
      for (let p = 0; p < w * h; p++) {
        if ([0, 1, 2].some((c) => bits[p * 4 + c] !== want[p * 3 + c])) {
          apart++;
        }
      }
      out[`stack many ${n}`] = apart;
      out[`stack many moved ${n}`] = await movedMedianApart(
        device,
        shots,
        pictures,
      );
    } finally {
      for (const picture of pictures) closePicture(device, picture);
    }
  }
  return out;
}

/** The pixels whose float bits differ between the GPU's median of `shots` moved and `stackPixels`'. */
async function movedMedianApart(
  device: GPUDevice,
  shots: Floats[],
  pictures: Picture[],
): Promise<number> {
  const { width: w, height: h } = shots[0];
  const warps = shots.map((_, k): Warp | null =>
    k ? [1, 0, 0, 1, (k % 9) * 4 - 16, (k % 7) * 3 - 9] : null,
  );
  const output = newPicture(device, w, h);
  try {
    await mergeOn(
      rowsInMemory(device),
      pictures.map((picture, k) => ({
        image: gridOfPicture(picture),
        warp: warps[k],
      })),
      'median',
      gridOfPicture(output),
    );
    const gpu = new Uint32Array((await floatsOf(device, output)).buffer);
    const lined = shots.map((shot, k) => {
      const layer = layerOf(shot, w, h);
      const warp = warps[k];
      return warp
        ? warpLayer(layer, warp)
        : { image: layer, covered: new Uint8Array(w * h).fill(1) };
    });
    const exact = stackPixels(
      lined.map(({ image }) => image),
      'median',
      lined.map(({ covered }) => covered),
    ).data;
    const want = new Uint32Array(exact.buffer);
    let apart = 0;
    for (let p = 0; p < w * h; p++) {
      if ([0, 1, 2].some((c) => gpu[p * 4 + c] !== want[p * 3 + c])) apart++;
    }
    return apart;
  } finally {
    closePicture(device, output);
  }
}

/**
 * The grays a merge lines shots up on, worked out on the GPU, against the
 * same sum in JavaScript on the same sized floats (`stack gray n`: pixels
 * apart by a bit, a NaN the same as a NaN; 0): this photo, the same past
 * 0–1, and the photo with odd floats strewn in (subnormals, ±0, ±∞, NaN),
 * at the size the merge aligns on and at its own.
 */
export async function exactAlignGrays(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const { bitmaps, close } = shotsOf(width, height);
  const photo = pictureOfBytes(device, bitmaps.photo);
  const bright = brightOf(device, await floatsWith(device, photo));
  const odd = await floatsOf(device, photo);
  const strewn = [
    1e-45,
    -1e-45,
    1.1754942e-38,
    3e-39,
    -0,
    NaN,
    Infinity,
    -Infinity,
  ];
  for (let i = 0; i < odd.length; i += 37) {
    if (i % 4 !== 3) odd[i] = strewn[(i / 37) % strewn.length];
  }
  const oddPicture = pictureOfFloats(device, width, height, odd);
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sizes = [
    [
      Math.max(8, Math.round(width * small)),
      Math.max(8, Math.round(height * small)),
    ],
    [width, height],
  ];
  try {
    let n = 0;
    for (const picture of [photo, bright.picture, oddPicture]) {
      for (const [w, h] of sizes) {
        const gray = await grayAt(device, picture, w, h);
        const sized = sizedPicture(device, picture, w, h);
        const floats = await floatsOf(device, sized);
        if (sized !== picture) closePicture(device, sized);
        const want = new Float32Array(w * h);
        for (let p = 0; p < w * h; p++) {
          want[p] =
            0.299 * floats[p * 4] +
            0.587 * floats[p * 4 + 1] +
            0.114 * floats[p * 4 + 2];
        }
        const got = new Uint32Array(gray.buffer);
        const bits = new Uint32Array(want.buffer);
        let apart = 0;
        for (let p = 0; p < w * h; p++) {
          const nan = Number.isNaN(gray[p]) && Number.isNaN(want[p]);
          if (got[p] !== bits[p] && !nan) apart++;
        }
        out[`stack gray ${n++}`] = apart;
      }
    }
  } finally {
    closePicture(device, photo);
    closePicture(device, bright.picture);
    closePicture(device, oddPicture);
    close();
  }
  return out;
}

/**
 * A merge no longer wanted stops at its next piece (`check` throws at the
 * second: a value changed under a full-size pass): it fails with what was
 * thrown and puts up no more pieces, in memory and a band at a time past
 * the budget (`stack stops mode` / `… spilled`: 0; NaN when it had one
 * piece only).
 */
export async function stoppedMerges(
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const w = 96;
  const h = 64;
  const count = 40;
  let seed = 3;
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pictures = Array.from({ length: count }, () => {
    const data = new Float32Array(w * h * 4);
    for (let i = 0; i < data.length; i++) {
      data[i] = i % 4 === 3 ? 1 : next();
    }
    return pictureOfFloats(device, w, h, data);
  });
  const ids = pictures.slice(1).map((_, k) => `stopped ${k}`);
  const out: Record<string, number> = {};
  try {
    for (const spilled of [false, true]) {
      for (const mode of ['median', 'mean', 'hdr', 'focus']) {
        const stop = new Error('No longer wanted.');
        let checks = 0;
        let after = 0;
        const props = layers.props('stack', {
          photos: ids,
          mode,
          align: false,
        });
        const budget = memoryBudget();
        const scratch = scratchNow();
        if (spilled) {
          keepMemoryBudget(SPILLED_BUDGET);
          keepScratch(memoryScratch());
        }
        let stopped = false;
        try {
          const made = await gpuStack(pictures[0], props as never, {
            ...NO_SETTINGS,
            device,
            scale: 1,
            status: () => {},
            check: () => {
              if (++checks === 2) throw stop;
              if (checks > 2) after++;
            },
            photo: (id) => {
              const picture = pictures[ids.indexOf(id) + 1];
              return picture ? otherOfPicture(device, picture) : null;
            },
            under: null,
          });
          if (made !== pictures[0]) closePicture(device, made);
        } catch (error) {
          stopped = error === stop;
        } finally {
          keepMemoryBudget(budget);
          keepScratch(scratch);
        }
        const key = `stack stops ${mode}${spilled ? ' spilled' : ''}`;
        out[key] = checks < 2 ? Number.NaN : stopped && !after ? 0 : 1;
      }
    }
  } finally {
    for (const picture of pictures) closePicture(device, picture);
  }
  return out;
}

/** `floats` past 0–1 (`brightPicture`), on the GPU, with its floats. */
function brightOf(device: GPUDevice, floats: Floats) {
  const data = brightPicture(floats.data, floats.width, floats.height);
  return {
    picture: pictureOfFloats(device, floats.width, floats.height, data),
    floats: { ...floats, data },
  };
}

/**
 * Each case's step against the 8-bit step as they show (`8-bit kind n`,
 * G3, or `8-bit sized kind n`; a size apart is a NaN; not a turned
 * camera's, whose edges the 8-bit engine warps in bytes and fills one
 * patch after another: its exact check is the measure); and on its shots
 * past 0–1 (the panorama's cut from the scene past 0–1): none NaN (`bright kind n nonfinite`), the
 * brightest level kept (`bright kind n most`) and the GPU against the CPU
 * (`exact bright kind n`); and each panorama made in tiles against it made
 * whole (`tiledApart`).
 */
export async function parityMerge(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const { bitmaps, close } = shotsOf(width, height);
  const pictures = Object.fromEntries(
    Object.entries(bitmaps).map(([name, b]) => [
      name,
      pictureOfBytes(device, b),
    ]),
  ) as Record<keyof typeof bitmaps, Picture>;
  // The scene past 0–1, cut as the shots are.
  const sceneBitmap = sceneOf(width, height);
  const scene = pictureOfBytes(device, sceneBitmap);
  sceneBitmap.close();
  const lit = brightOf(device, await floatsWith(device, scene));
  closePicture(device, scene);
  const cut = (x: number, w: number): Floats => {
    const data = new Float32Array(w * height * 4);
    for (let y = 0; y < height; y++) {
      const from = (y * lit.floats.width + x) * 4;
      data.set(lit.floats.data.subarray(from, from + w * 4), y * w * 4);
    }
    return { data, width: w, height };
  };
  const brightShots: Record<string, Floats> = {
    photo: brightOf(device, await floatsWith(device, pictures.photo)).floats,
    first: cut(0, width),
    along: cut(lit.floats.width - width, width),
    'turned first': turnedOf(lit.floats, width, false),
    turned: turnedOf(lit.floats, width, true),
  };
  for (const shot of ['moved', 'blurred'] as const) {
    brightShots[shot] = brightOf(
      device,
      await floatsWith(device, pictures[shot]),
    ).floats;
  }
  for (const shot of ['moved', 'along'] as const) {
    brightShots[`${shot} small`] = resamplePixels(
      brightShots[shot],
      Math.round(width * 0.75),
      Math.round(height * 0.75),
      'bicubic',
    );
  }
  closePicture(device, lit.picture);
  const out: Record<string, number> = {};
  try {
    const counts = { stack: 0, panorama: 0 };
    for (const entry of CASES) {
      const n = counts[entry.kind]++;
      const given = { photos: [OTHER_PHOTO], ...entry.given };
      const props = layers.props(entry.kind, given);
      const from = firstOf(entry);
      const layer = layers.layer(entry.kind, given);
      if (!layer) throw new Error(`"${entry.kind}" has no GPU renderer yet.`);
      const shown = await layer(
        pictures[from],
        contextOf(device, pictures[entry.other], 1),
      );
      const gpu = await floatsWith(device, shown);
      if (shown !== pictures[from]) closePicture(device, shown);
      if (entry.other !== 'turned') {
        const bytes = await eightBit(
          entry.kind,
          props,
          bitmaps[from],
          bitmaps[entry.other],
          null,
        );
        // Shots of another size the 8-bit engine sizes by the canvas's smoothing.
        const sized = entry.other.endsWith(' small') ? 'sized ' : '';
        out[`8-bit ${sized}${entry.kind} ${n}`] =
          bytes.length === gpu.data.length
            ? layerApart(bytes, gpu.data).max
            : Number.NaN;
      }
      Object.assign(
        out,
        await spilledApart(
          device,
          entry,
          n,
          props,
          pictures[from],
          pictures[entry.other],
        ),
      );
      const input = brightShots[from];
      const other = brightShots[entry.other];
      const inputPicture = pictureOfFloats(
        device,
        input.width,
        input.height,
        input.data,
      );
      const otherPicture = pictureOfFloats(
        device,
        other.width,
        other.height,
        other.data,
      );
      const bright = await rendered(
        device,
        entry,
        props,
        inputPicture,
        otherPicture,
        1,
      );
      const unfilled = await unfilledOf(
        device,
        entry,
        props,
        inputPicture,
        otherPicture,
        1,
      );
      closePicture(device, inputPicture);
      closePicture(device, otherPicture);
      out[`bright ${entry.kind} ${n} nonfinite`] = bright.data.filter(
        (v) => !Number.isFinite(v),
      ).length;
      let most = 0;
      for (let i = 0; i < bright.data.length; i++) {
        if (i % 4 !== 3) most = Math.max(most, bright.data[i]);
      }
      out[`bright ${entry.kind} ${n} most`] = Math.round(most * 25500) / 100;
      const exact = exactOf(entry, props, input, other, unfilled);
      // Warped between picture and clear, a pixel a billionth there has a
      // color on one side and none on the other: there as it shows.
      const apart = entry.other === 'turned' ? shownApart : farthest;
      out[`exact bright ${entry.kind} ${n}`] = sizeApart(bright, exact)
        ? Number.NaN
        : apart(bright.data, exact.data);
      if (entry.kind === 'panorama') {
        Object.assign(
          out,
          await tiledApart(
            device,
            n,
            props,
            pictures[from],
            pictures[entry.other],
          ),
        );
      }
    }
  } finally {
    for (const picture of Object.values(pictures))
      closePicture(device, picture);
    close();
  }
  return out;
}

/** The side tiles are cut to here: a few times less than the bench's photo, as a 30,000 px panorama is past the GPU's. */
const TILE_SIDE = 128;

/**
 * The panorama made in tiles of `TILE_SIDE` (its shots sized in tiles
 * too where they pass it) against the same panorama as one picture
 * (`tiled panorama n`, 0: the same pixels), and its largest tile's side
 * (`tiled panorama n side`, at most `TILE_SIDE`); a size apart is a NaN.
 */
async function tiledApart(
  device: GPUDevice,
  n: number,
  props: Props,
  input: Picture,
  other: Picture,
): Promise<Record<string, number>> {
  const one = await rendered(
    device,
    { kind: 'panorama', other: 'along', given: {} },
    props,
    input,
    other,
    1,
  );
  const tiled = await panoramaTiles(
    input,
    props as never,
    contextOf(device, other, 1),
    { side: TILE_SIDE },
  );
  try {
    const floats = await floatsOfTiled(device, tiled);
    return {
      [`tiled panorama ${n}`]:
        one.width !== tiled.width || one.height !== tiled.height
          ? Number.NaN
          : farthest(floats, one.data),
      [`tiled panorama ${n} side`]: Math.max(
        ...tiled.tiles.map(({ box }) => Math.max(box.width, box.height)),
      ),
    };
  } finally {
    closeTiled(device, tiled);
  }
}

/** A budget far below what any case holds: 256 KiB, half of it kept in memory. */
const SPILLED_BUDGET = 256 * 1024;

/** A scratch in memory with room to spare: what the engine's scratch does without a disk. */
function memoryScratch(): Scratch {
  const disk = memoryDisk();
  return {
    write: (data) => disk.write(data),
    read: (name) => disk.read(name),
    readPart: async (name, at, bytes) =>
      (await disk.read(name)).slice(at, at + bytes),
    remove: (name) => disk.remove(name),
    setRoom: () => {},
    free: () => Number.MAX_SAFE_INTEGER,
  };
}

/** `work` past a budget far too small for it (`SPILLED_BUDGET`), through a scratch in memory. */
export async function pastBudget<T>(work: () => Promise<T>): Promise<T> {
  const budget = memoryBudget();
  const scratch = scratchNow();
  keepMemoryBudget(SPILLED_BUDGET);
  keepScratch(memoryScratch());
  try {
    return await work();
  } finally {
    keepMemoryBudget(budget);
    keepScratch(scratch);
  }
}

/**
 * The case made past a budget far too small for it (`pastBudget`), a band
 * at a time, against it made in memory: `spilled kind n`, the floats whose
 * bits differ (0: the same pixels; a stack's other shot read back too,
 * `spilled read stack n`; a panorama whose edges are filled, `spilled fill
 * panorama n`). A size apart is a NaN.
 */
async function spilledApart(
  device: GPUDevice,
  entry: Case,
  n: number,
  props: Props,
  input: Picture,
  other: Picture,
): Promise<Record<string, number>> {
  const whole = await rendered(device, entry, props, input, other, 1);
  const fill = entry.given.fillEdges ? 'fill ' : '';
  const out: Record<string, number> = {};
  // A stack's other shots bound as they are on the GPU, then read back a
  // band at a time, as from the scratch.
  for (const read of entry.kind === 'stack' ? [false, true] : [false]) {
    const spilled = await pastBudget(() =>
      rendered(device, entry, props, input, other, 1, read),
    );
    out[`spilled ${read ? 'read ' : ''}${fill}${entry.kind} ${n}`] = sizeApart(
      spilled,
      whole,
    )
      ? Number.NaN
      : bitsApart(spilled.data, whole.data);
  }
  return out;
}

/** How many of two pictures' floats differ in a bit. */
export function bitsApart(one: Float32Array, two: Float32Array): number {
  const a = new Uint32Array(one.buffer, one.byteOffset, one.length);
  const b = new Uint32Array(two.buffer, two.byteOffset, two.length);
  let apart = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) apart++;
  return apart;
}
