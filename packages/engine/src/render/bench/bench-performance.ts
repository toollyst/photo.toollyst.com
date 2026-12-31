import { getLayerSpec, layerSpecs } from '../../layers';
import { fusedLayerOf } from '../../layers/gpu-points';
import { CLEAR_PIXELS } from '../../layers/panorama/edges-gpu';
import { layerStyle } from '../../layers/style';
import { forgetUpscaled } from '../../layers/upscale/gpu';
import type { PropSchema } from '../../schema';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { DEFAULT_OUTPUT, encodeBitmap, encodePicture } from '../encode';
import { keepWarpsFound } from '../files';
import { gpuDevice, openWith } from '../gpu/device';
import { runCountPass } from '../gpu/math/count';
import { type FusedLayer, fusedPicture } from '../gpu/math/fused';
import { forgetKeptDrawings } from '../gpu/paint/kept-drawings';
import {
  closePicture,
  emptyPool,
  type Picture,
  pictureOfBitmap,
  pooledPictureBytes,
} from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import { screenFrame } from '../gpu/screen';
import { styledPicture } from '../gpu/style';
import { bandedMerges } from '../merge-hold';
import { forgetModelAnswers } from '../models/model-answers';
import { modelRuns } from '../models/onnx';
import { chainsOf, pixelsAt } from '../pipeline';
import { scratchNow } from '../scratch';
import { previewScaleOf, scaledSize } from '../screen/copy-sizes';
import { previewAt } from '../screen/previews';
import { drop, openPhoto } from '../sources';
import { type PhotoState, photos, type Work } from '../state';
import { forgetStrokeDrawings, strokesPainted } from '../strokes/stroke-cache';
import { pictureOf as surfacePicture } from '../surface';
import { benchProps, canvasStep, gpuContext, gpuLayer, settled } from './bench';
import { canvasCopyOf } from './bench-canvas-step';
import { DRAWING_CASES } from './bench-drawing';
import { EXACT_PICTURES } from './bench-exact';
import { GEOMETRY_PICTURES } from './bench-exact-geometry';
import { type GpuMemory, meterDevice } from './bench-memory';
import { panoramaShot, turnedShot } from './bench-merge';
import { watchPasses } from './bench-passes';
import {
  BENCH_LAYER,
  cutOutOf,
  OTHER_PHOTO,
  otherPhotoOf,
  petEyesOf,
  pictureOf,
  redDressOf,
  redEyesOf,
  samePhotoOf,
  shotIds,
  shotOf,
  sizedShot,
  sizedShotIds,
  sizedShotOf,
  softOf,
  vividOf,
} from './bench-pictures';
import { FLOOR, RETOUCH_CASES } from './bench-retouch';
import { samePictures } from './bench-same';
import {
  type Hold,
  longestByMedian,
  type SubmitsSeen,
  watchSubmits,
} from './bench-submits';
import { type Timing, timeRuns } from './bench-timing';

/*
 * Worker only. G5's bench (docs/high-bit-pipeline.md §4, §5 P7 WP10): how
 * long the 8-bit engine (`canvas`) and the GPU engine (`gpu`) take, on the
 * bench's made-up photo, so the user can set the speed budget from real
 * numbers. It measures; it judges nothing (the budget is the user's).
 * Each hook times its runs after a warm-up (`timeRuns`: the median, least
 * and most); `bench-gates.ts` runs them by name (`performance-…`).
 *
 * What the GPU side pays is what the switched pipeline will pay: pictures
 * stay on the GPU between layers, so a layer's or a chain's time has no
 * upload and no read back (a layer that bridges to the CPU, as most of the
 * Filter Gallery and the SVG filter do, pays its own). The photo's one
 * upload is timed apart (`upload`). A frame for the screen is drawn on the
 * GPU and handed over as a bitmap (`screenFrame`), never read back; the
 * 8-bit side's frame is its copy (`canvasCopyOf`). An export reads the picture
 * back as its file takes it (`encodePicture`). Every time waits for the
 * GPU's queue to finish, and the 8-bit side for its canvas's drawing
 * (`settled`).
 */

type Engine = 'canvas' | 'gpu';
type Props = Record<string, unknown>;

/** A picture's size and the scale its layers see (below 1, a preview of a larger photo). */
type Sized = { width: number; height: number; scale?: number };

/** A screen's frame at most this long a side: a 1280 px wide stage at 2× (`frameSide`). */
export const SCREEN_SIDE = 2560;

/**
 * The typical chain: ten adjustment layers (the levels through a soft
 * ellipse mask), then a text and a shape above them, each with the
 * bench's settings (`benchProps`: a quarter of the way from the default)
 * or a drawing case's.
 */
const ADJUSTMENTS = [
  'adjust',
  'exposure',
  'curve',
  'levels',
  'hue',
  'color-balance',
  'selective-color',
  'channel-mixer',
  'color-grading',
  'vignette',
];
const MASKED = 'levels';
const MASK: Props = {
  mask: 'ellipse',
  maskArea: { x: 0.15, y: 0.2, width: 0.6, height: 0.55 },
  maskFeather: 12,
};
const DRAWN = [
  'text two lines, outlined, box behind',
  'shape rounded, dashed outside',
];

type ChainLayer = { kind: string; props: Props };

function chainOf(): ChainLayer[] {
  return [
    ...ADJUSTMENTS.map((kind) => ({
      kind,
      props:
        kind === MASKED ? { ...benchProps(kind), ...MASK } : benchProps(kind),
    })),
    ...DRAWN.map((name) => {
      const drawing = DRAWING_CASES[name];
      if (!drawing) throw new Error(`No drawing case "${name}".`);
      const [kind, given] = drawing;
      return { kind, props: given };
    }),
  ];
}

/** The chain's layer the slider drag moves: the lowest adjustment (all above it computed again) or the highest. */
const DRAGGED = { bottom: 0, top: ADJUSTMENTS.length - 1 } as const;

/**
 * `props` with one slider moved: the layer's first number the bench moved
 * from its default, moved further by a share that differs from run to
 * run, so no run's result is one computed before.
 */
function slid(kind: string, props: Props, run: number): Props {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  for (const [name, prop] of Object.entries(spec.props as PropSchema)) {
    if (prop.type !== 'number') continue;
    const value = props[name];
    if (typeof value !== 'number' || value === prop.default) continue;
    const moved =
      prop.default + (value - prop.default) * (1 + 0.1 * (((run % 7) + 7) % 7));
    return {
      ...props,
      [name]: Math.min(prop.max, Math.max(prop.min, moved)),
    };
  }
  throw new Error(`"${kind}" has no slider the bench moved.`);
}

/** A person's size at 24 MP, 900 × 1600 px: an ellipse to patch or move. */
const PERSON: Props = {
  mask: 'ellipse',
  maskArea: { x: 0.3, y: 0.4, width: 0.15, height: 0.4 },
  maskFeather: 0,
};

/** A heavy setting's kind that is no layer's: a layer style (its values, `STYLE_PROPS`) put on what a layer draws (`styledPicture`). */
export const STYLE_ROW = 'style';

/** A kind's own numbers at their defaults, not where the bench moves them: rows that say what they are of whole (a star of 50 points is 4,800 faces revolved, 35,280 with the bench's round corners). */
const unmoved = (kind: string): Props =>
  Object.fromEntries(
    Object.entries((getLayerSpec(kind)?.props ?? {}) as PropSchema).flatMap(
      ([name, prop]) => (prop.type === 'number' ? [[name, prop.default]] : []),
    ),
  );

/**
 * Settings that cost more than the bench's (G5 holds every setting to 1 s
 * at 24 MP, not only the defaults): a row each in the layers' table, over
 * the bench's settings. The other photo stands for every photo a stack
 * reads.
 */
export const HEAVY_SETTINGS: {
  name: string;
  /** A layer's kind, or `STYLE_ROW`. */
  kind: string;
  given: Props;
  /** Timed as a run after the first: what the first found kept (a merge's warps, `again` of `LayerInput`). */
  again?: boolean;
  /** Timed on the preview alone: at full size it is worked out after it, past the budget. */
  previewOnly?: boolean;
  /** What it works on (`WITH_WORK`), when not its kind's. */
  work?: string;
}[] = [
  { name: 'extrude', kind: 'stylize', given: { method: 'extrude' } },
  {
    name: 'extrude 8 px',
    kind: 'stylize',
    given: { method: 'extrude', blockSize: 8 },
  },
  {
    name: 'extrude 2 px',
    kind: 'stylize',
    given: { method: 'extrude', blockSize: 2 },
  },
  // The deepest the slider goes, on the smallest and largest blocks.
  {
    name: 'extrude pyramids 2 px',
    kind: 'stylize',
    given: {
      method: 'extrude',
      extrude: 'pyramids',
      blockSize: 2,
      depth: 255,
    },
  },
  {
    name: 'extrude 255 px',
    kind: 'stylize',
    given: { method: 'extrude', blockSize: 255, depth: 255 },
  },
  {
    name: 'oil paint 30 px',
    kind: 'stylize',
    given: { method: 'oil', brush: 30 },
  },
  // At 4 px a lens or motion blur is undone at full size, the most work;
  // past it on a smaller copy.
  {
    name: 'sharpen lens 4 px',
    kind: 'sharpen',
    given: { remove: 'lens', radius: 4 },
  },
  { name: 'sharpen lens', kind: 'sharpen', given: { remove: 'lens' } },
  {
    name: 'sharpen motion 4 px',
    kind: 'sharpen',
    given: { remove: 'motion', radius: 4, angle: 30 },
  },
  {
    name: 'transform angle + fill',
    kind: 'transform',
    given: { edges: 'fill' },
  },
  {
    name: 'transform 45° + fill',
    kind: 'transform',
    given: { edges: 'fill', angle: 45 },
  },
  // Sixteen shots of the photo's size, each moved a little and lit a
  // little apart, each way to merge them; fifteen of other sizes, each
  // its own picture and size (each sized as it is merged); and a median of eighty, lined up the first time and
  // again.
  ...['hdr', 'light', 'focus', 'median', 'mean', 'lighten', 'darken'].map(
    (mode) => ({
      name: `stack × 16 ${mode}`,
      kind: 'stack',
      given: { mode, photos: shotIds(15) },
    }),
  ),
  {
    name: 'stack × 16 hdr, sized',
    kind: 'stack',
    given: { photos: sizedShotIds(15) },
  },
  {
    name: 'stack × 80 median',
    kind: 'stack',
    given: {
      mode: 'median',
      photos: shotIds(79),
    },
  },
  {
    name: 'stack × 80 median, again',
    kind: 'stack',
    given: {
      mode: 'median',
      photos: shotIds(79),
    },
    again: true,
  },
  // And 160 and 300 of them, as their preview shows them first.
  ...[160, 300].flatMap((count) =>
    [false, true].map((again) => ({
      name: `stack × ${count} median${again ? ', again' : ''}`,
      kind: 'stack',
      given: { mode: 'median', photos: shotIds(count - 1) },
      again,
      previewOnly: true,
    })),
  ),
  // Two shots of a turned camera, about 8 % clear round them. The layer's
  // own row is on shots with none, its warp at the bench's 25 %.
  {
    name: 'panorama boundary warp',
    kind: 'panorama',
    given: { layout: 'cylindrical', boundaryWarp: 100 },
    work: 'panorama turned',
  },
  {
    name: 'panorama fill edges',
    kind: 'panorama',
    given: { layout: 'cylindrical', boundaryWarp: 0, fillEdges: true },
    work: 'panorama turned',
  },
  { name: 'hdr-toning radius 50%', kind: 'hdr-toning', given: { radius: 50 } },
  // The slider's default, which the bench's moved settings never time, and
  // as far as it goes, where a tile's pixels share the work
  // (`gpu/math/rank-planes.ts`).
  { name: 'median radius 2', kind: 'median', given: { radius: 2 } },
  { name: 'median radius 40', kind: 'median', given: { radius: 40 } },
  // The blurs with work of their own. A radius is a share of the shorter
  // side: the bench's (3.6 %), then on 24 MP the largest aperture worked
  // out at full size, and the most pixels a smart blur reads for each.
  { name: 'blur lens', kind: 'blur', given: { method: 'lens' } },
  {
    name: 'blur lens 8 px',
    kind: 'blur',
    given: { method: 'lens', radius: 0.2 },
  },
  // Its depth model answers at once in the bench, and is asked again each
  // run: a picture's first time, our part of it.
  { name: 'blur lens by depth', kind: 'blur', given: { method: 'depth' } },
  { name: 'blur path', kind: 'blur', given: { method: 'path' } },
  {
    name: 'blur smart 11 px',
    kind: 'blur',
    given: { method: 'smart', radius: 0.275 },
  },
  {
    name: 'inpaint large hole',
    kind: 'inpaint',
    given: {
      mask: 'ellipse',
      maskArea: { x: 0.3, y: 0.25, width: 0.4, height: 0.5 },
      maskFeather: 0,
    },
  },
  {
    // Sampling only inside the hole: no level has anywhere to copy from,
    // so the fill is only smooth, walked at the coarsest level alone.
    name: 'inpaint half the picture, nothing to sample',
    kind: 'inpaint',
    given: {
      mask: 'ellipse',
      maskArea: { x: 0.105, y: 0.105, width: 0.79, height: 0.79 },
      maskFeather: 0,
      sampling: 'include',
      samplingStrokes: [{ erase: false, size: 2, points: [0.5, 0.5] }],
    },
  },
  // What is patched, or moved and filled where it was: a person's size
  // (4.7 % of the picture), nearly all of it, the large hole's own, and
  // along a plane.
  {
    name: 'patch person',
    kind: 'patch',
    given: { ...PERSON, byX: 40, byY: 0 },
  },
  {
    name: 'patch 81 %',
    kind: 'patch',
    given: {
      mask: 'rect',
      maskArea: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 },
      maskFeather: 0,
      byX: 5,
      byY: 0,
    },
  },
  {
    name: 'move person',
    kind: 'patch',
    given: { ...PERSON, mode: 'move', byX: 40, byY: 0 },
  },
  {
    name: 'move large hole',
    kind: 'patch',
    given: {
      mode: 'move',
      mask: 'ellipse',
      maskArea: { x: 0.3, y: 0.25, width: 0.4, height: 0.5 },
      maskFeather: 0,
      byX: 20,
      byY: 0,
    },
  },
  {
    name: 'move person, plane',
    kind: 'patch',
    given: { ...PERSON, ...FLOOR, mode: 'move', byX: 40, byY: 5 },
  },
  // A face's spots, each a brush 1 % of the shorter side.
  {
    name: 'heal 100 spots',
    kind: 'heal',
    given: {
      strokes: Array.from({ length: 100 }, (_, k) => ({
        erase: false,
        size: 1,
        soft: 30,
        points: [((k % 10) + 0.5) / 10, (Math.floor(k / 10) + 0.5) / 10],
      })),
    },
  },
  // And one as large as such a brush gets, from the whole picture round it.
  {
    name: 'heal spot 20 %',
    kind: 'heal',
    given: {
      strokes: [{ erase: false, size: 20, soft: 30, points: [0.5, 0.5] }],
    },
  },
  // Eyes found in the whole picture, with nothing else bright (or red) in
  // it, and with much that is.
  {
    name: 'red-eye pet',
    kind: 'red-eye',
    given: { type: 'pet' },
    work: 'pet eyes',
  },
  {
    name: 'red-eye pet, bright sky',
    kind: 'red-eye',
    given: { type: 'pet' },
    work: 'pet eyes, sky',
  },
  {
    name: 'red-eye, red dress',
    kind: 'red-eye',
    given: {},
    work: 'red dress',
  },
  {
    name: 'gallery cutout 30',
    kind: 'gallery',
    given: { effect: 'cutout', size: 30 },
  },
  {
    name: 'gallery paint daubs 30',
    kind: 'gallery',
    given: { effect: 'paint-daubs', size: 30 },
  },
  // A 3D object's faces (docs/build/items/E-22.md): 4,608 of them small,
  // 4,800 long and slanted, twisted sides behind a front, a path's, few
  // with artwork on the front, the star's as large as the picture, and as
  // many as a star's points go (96,000).
  ...(
    [
      ['shape', 'ellipse revolved', { shape: 'ellipse', threeD: 'revolve' }],
      [
        'shape',
        'star 50 revolved',
        { shape: 'star', points: 50, threeD: 'revolve' },
      ],
      [
        'shape',
        'ellipse beveled, twisted',
        {
          shape: 'ellipse',
          threeD: 'extrude',
          threeDTwist: 360,
          threeDBevel: 'round',
          threeDBevelBoth: true,
        },
      ],
      ['path', 'leaf revolved', { threeD: 'revolve' }],
      [
        'shape',
        'extruded, artwork on it',
        { threeD: 'extrude', threeDArt: BENCH_LAYER },
      ],
      [
        'shape',
        'star 50 revolved, whole picture',
        {
          shape: 'star',
          points: 50,
          threeD: 'revolve',
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        },
      ],
      [
        'shape',
        'star 1000 revolved',
        { shape: 'star', points: 1000, threeD: 'revolve' },
      ],
    ] as [string, string, Props][]
  ).map(([kind, name, given]) => ({
    name: `3D ${name}`,
    kind,
    given: { ...unmoved(kind), ...given },
  })),
  // A built-in pattern's largest repeat, a tile as large as the picture's
  // shorter side: a fill layer's, a shape's, a layer style's.
  ...['waves', 'bricks', 'crosshatch'].map((pattern) => ({
    name: `pattern ${pattern} 100%`,
    kind: 'pattern',
    given: { pattern, size: 100 },
  })),
  {
    name: 'shape pattern fill 100%',
    kind: 'shape',
    given: { fillStyle: 'pattern', fillPattern: 'waves', fillPatternSize: 100 },
  },
  {
    name: 'style pattern overlay 100%',
    kind: STYLE_ROW,
    given: {
      stylePattern: true,
      stylePatternName: 'waves',
      stylePatternSize: 100,
    },
  },
  {
    name: 'graph stacked columns',
    kind: 'graph',
    given: { graph: 'stacked-column' },
  },
];

type Drawing = (width: number, height: number) => ImageBitmap;

/**
 * Layers the bench's photo and settings leave nothing to do, and what
 * gives them work: settings over the bench's, a picture they change, or
 * one under the layer they are on. A heavy setting may name its own
 * (`work`).
 */
const WITH_WORK: Record<
  string,
  {
    given?: Props;
    picture?: Drawing;
    /** The other open photo, when not the bench's. */
    other?: Drawing;
    under?: Drawing;
    /** Settings that leave clear what the timed ones fill: how much of the picture that is, is told (`LayerTime`'s `empty`). */
    empty?: Props;
  }
> = {
  crop: { given: { area: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } } },
  trim: { picture: cutOutOf },
  matting: { picture: cutOutOf },
  'red-eye': { picture: redEyesOf },
  'pet eyes': { picture: petEyesOf },
  'pet eyes, sky': {
    picture: (width, height) => petEyesOf(width, height, true),
  },
  'red dress': { picture: redDressOf },
  ntsc: { picture: vividOf },
  // Strokes, an area moved and a tilted frame: what each is held to the
  // exact result with, its first case.
  ...Object.fromEntries(
    ['heal', 'clone', 'patch'].map((kind) => [
      kind,
      { given: RETOUCH_CASES[kind][0].given },
    ]),
  ),
  dodge: { given: EXACT_PICTURES.dodge.cases[0] },
  'perspective-crop': {
    given: GEOMETRY_PICTURES['perspective-crop'].cases[0],
  },
  'convert-profile': { given: { space: 'display-p3' } },
  match: { given: { photos: [OTHER_PHOTO] } },
  panorama: {
    given: { photos: [OTHER_PHOTO] },
    picture: (width, height) => panoramaShot(width, height, false),
    other: (width, height) => panoramaShot(width, height, true),
  },
  'panorama turned': {
    given: { photos: [OTHER_PHOTO] },
    picture: (width, height) => turnedShot(width, height, false),
    other: (width, height) => turnedShot(width, height, true),
    empty: { boundaryWarp: 0, fillEdges: false },
  },
  'match-focus': { picture: cutOutOf, under: softOf },
  [STYLE_ROW]: { picture: cutOutOf },
  ...Object.fromEntries(
    ['light-wrap', 'harmonize', 'cast-shadow', 'match-grain'].map((kind) => [
      kind,
      { picture: cutOutOf, under: otherPhotoOf },
    ]),
  ),
};

/** The kinds the bench times: every layer, which have a GPU renderer, and the Filter Gallery's effects. */
function plan() {
  const kinds = Object.keys(layerSpecs);
  const effect = (getLayerSpec('gallery')?.props as PropSchema | undefined)
    ?.effect;
  return {
    kinds,
    gpu: [...kinds.filter((kind) => gpuLayer(kind) !== null), STYLE_ROW],
    gallery:
      effect?.type === 'select'
        ? effect.options.map((option) => String(option.value))
        : [],
    chain: chainOf().map(({ kind }) => kind),
    heavy: HEAVY_SETTINGS,
    screenSide: SCREEN_SIDE,
  };
}

const failed = (done: { error?: string }) => {
  if (done.error) throw new Error(done.error);
};

/** The 8-bit engine's steps from `input`, one after another: the last result (the caller's to close, unless it is `input`). */
async function canvasChain(
  input: ImageBitmap,
  chain: ChainLayer[],
  scale: number,
): Promise<ImageBitmap> {
  let current = input;
  for (const { kind, props } of chain) {
    const done = await canvasStep(kind, current, props, scale);
    failed(done);
    if (done.bitmap !== current && current !== input) current.close();
    current = done.bitmap;
  }
  settled(current);
  return current;
}

/**
 * The GPU engine's layers from `input`, one after another, the queue
 * done: the last picture (the caller's, unless it is `input`). Layers in
 * a row that only change each pixel's color run as one pass, as the
 * preview runs them (`previews.ts`).
 */
async function gpuChain(
  device: GPUDevice,
  input: Picture,
  chain: ChainLayer[],
  context: GpuContext,
): Promise<Picture> {
  let current = input;
  for (let i = 0; i < chain.length; ) {
    const points: FusedLayer[] = [];
    let next = i;
    for (; next < chain.length; next++) {
      const point = fusedLayerOf(chain[next].kind, chain[next].props, current);
      if (!point) break;
      if (point !== 'same') points.push(point);
    }
    let out: Picture;
    if (next > i + 1 && points.length > 1) {
      out = fusedPicture(device, current, points);
      i = next;
    } else {
      const { kind, props } = chain[i];
      const layer = gpuLayer(kind, props);
      if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
      out = await layer(current, context);
      i++;
    }
    if (out !== current && current !== input) closePicture(device, current);
    current = out;
  }
  await device.queue.onSubmittedWorkDone();
  return current;
}

/** The bytes of shots a bench row puts on the GPU at once (`onGpu`). */
const SHOTS_HELD = 8 * 1024 ** 3;

/**
 * The bench's photo (with `other`, the other photo too; with `same`, one
 * of its size: in a preview, another photo's preview, as the pipeline
 * gives it, `previews.ts`'s `shownPreview`) on the GPU, uploaded before
 * any time, with a context for layers at `scale`.
 */
async function onGpu(
  { width, height, scale = 1 }: Sized,
  other = true,
  same: string[] = [],
  /** What the layer has to work on (`WITH_WORK`). */
  work: (typeof WITH_WORK)[string] = {},
) {
  const device = await gpuDevice();
  const upload = (draw: Drawing) => {
    const bitmap = draw(width, height);
    const picture = pictureOfBitmap(device, bitmap);
    // The bench keeps its own two; the rest are drawn for this.
    if (draw !== pictureOf && draw !== otherPhotoOf) bitmap.close();
    return picture;
  };
  const input = upload(work.picture ?? pictureOf);
  const second = other ? upload(work.other ?? otherPhotoOf) : null;
  const under = work.under ? upload(work.under) : null;
  // Each shot its own picture, as many as `SHOTS_HELD` hold: past that
  // (80 of 24 MP, 30 GB, which the engine keeps on the disk's scratch, not
  // the GPU) the shots repeat, and a repeated one lines up as found.
  const most = Math.max(1, Math.floor(SHOTS_HELD / (width * height * 16)));
  const drawn = new Map<number | string, Picture>();
  const shots = new Map<string, Picture>();
  for (const id of same) {
    const sized = sizedShotOf(id, width, height);
    if (sized) {
      const picture = pictureOfBitmap(device, sized);
      sized.close();
      drawn.set(id, picture);
      shots.set(id, picture);
      continue;
    }
    const shot = (shotOf(id) ?? 0) % most;
    let picture = drawn.get(shot);
    if (!picture) {
      const bitmap = samePhotoOf(width, height, shot);
      picture = pictureOfBitmap(device, bitmap);
      if (shot) bitmap.close();
      drawn.set(shot, picture);
    }
    shots.set(id, picture);
  }
  await device.queue.onSubmittedWorkDone();
  return {
    device,
    input,
    /** Shots of their own among those given, this photo's own with them. */
    own: new Set(shots.values()).size + 1,
    context: {
      ...gpuContext(device, second, scale, { width, height }, shots),
      ...(under ? { under } : {}),
    },
    close() {
      closePicture(device, input);
      if (second) closePicture(device, second);
      if (under) closePicture(device, under);
      for (const shot of drawn.values()) closePicture(device, shot);
    },
  };
}

/**
 * The bench's photo for the 8-bit engine: a copy of its own, as the
 * bench's pictures (`pictureOf`) are kept only four at a time and the
 * oldest is closed, which may be this one while it is used.
 */
const canvasPhoto = (width: number, height: number) =>
  createImageBitmap(pictureOf(width, height));

/**
 * A layer whose warm-up takes this long is timed once (`timeRuns`'s
 * `enough`): a few seconds each way is what the budget needs to know, and
 * three more runs of the slowest cost the section most of its time.
 */
const ENOUGH_MS = 4000;

type LayerInput = Sized & {
  kind: string;
  engine: Engine;
  runs: number;
  /** Settings over the bench's (a Filter Gallery effect). */
  given?: Props;
  /** What it works on (`WITH_WORK`), when not its kind's. */
  work?: string;
  /**
   * Each run after the first keeps what the first found (a merge's
   * warps, `files.ts`'s `warpsFound`); else each run finds it again, as
   * a first does.
   */
  again?: boolean;
};

type LayerTime = {
  timing: Timing;
  /** The layer gave its input back, or a picture no pixel of which differs from it: it had nothing to do. */
  passthrough: boolean;
  /**
   * How many times a model ran in the warm-up, then in each timed run: a
   * model sees each run's picture as new (its answers are forgotten
   * outside the time).
   */
  models?: number[];
  /** Strokes painted in the warm-up, then in each timed run: every one again, none laid on as kept. */
  strokes?: number[];
  /** A merge's shots, and how many are pictures of their own (`SHOTS_HELD`: the rest repeat them). */
  shots?: { given: number; own: number };
  /** Whether a merge was past the memory budget, made a band at a time (Merge photos, every row of it). */
  banded?: boolean;
  /** The share of the picture that was clear for the layer to fill (`WITH_WORK`'s `empty`), 0–1. */
  empty?: number;
};

/** What the layer works on: `named`, else its kind's. */
function workOf(kind: string, named?: string) {
  if (named && !WITH_WORK[named]) throw new Error(`No work "${named}".`);
  return WITH_WORK[named ?? kind];
}

/**
 * A row's settings (the bench's, what gives the layer work, the row's own
 * over them) and its layer with them, on the GPU: a layer style on the
 * picture for `STYLE_ROW`.
 */
function layerOf(
  kind: string,
  work: (typeof WITH_WORK)[string],
  given?: Props,
) {
  const style = kind === STYLE_ROW;
  const props = {
    ...(style ? {} : benchProps(kind)),
    ...work?.given,
    ...given,
  };
  const layer = style ? styleLayer(props) : gpuLayer(kind, props);
  if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
  return { props, layer };
}

/** The layer style `values` say, put on a picture as the pipeline puts it on what a layer draws, nothing under it. */
function styleLayer(values: Props) {
  const style = layerStyle(values);
  if (!style) throw new Error('These values draw no layer style.');
  return (input: Picture, { device }: GpuContext) =>
    styledPicture(device, input, style, null);
}

/** The shots of one scene a layer's settings name (`shotIds`, `sizedShotIds`). */
const shotsAmong = ({ photos: given }: Props) =>
  Array.isArray(given)
    ? (given as string[]).filter(
        (id) => shotOf(id) !== null || sizedShot(id) > 0,
      )
    : [];

/** Lets go, outside the time, of what a run kept that the next would lay on instead of its own work: drawings, painted strokes, a model's answers. */
function forgetRun(device: GPUDevice) {
  forgetKeptDrawings();
  forgetStrokeDrawings();
  forgetModelAnswers();
  forgetUpscaled(device);
}

/** How far `count` rose from lap to lap. */
function lapsOf(count: () => number) {
  let before = count();
  const laps: number[] = [];
  return {
    laps,
    lap() {
      const now = count();
      laps.push(now - before);
      before = now;
    },
  };
}

/** One layer's step, as the pipeline computes it (the layer, then its mask and blend). */
async function layerTime({
  kind,
  engine,
  runs,
  given,
  work: named,
  width,
  height,
  scale = 1,
  again = false,
}: LayerInput): Promise<LayerTime> {
  const work = workOf(kind, named);
  let passthrough = false;
  if (engine === 'canvas') {
    const props = { ...benchProps(kind), ...work?.given, ...given };
    const bitmap = await canvasPhoto(width, height);
    try {
      const timing = await timeRuns(
        async () => {
          const done = await canvasStep(kind, bitmap, props, scale);
          failed(done);
          settled(done.bitmap);
          return done.bitmap;
        },
        {
          runs,
          enough: ENOUGH_MS,
          after: (made) => {
            passthrough = made === bitmap;
            if (made !== bitmap) made.close();
          },
        },
      );
      return { timing, passthrough };
    } finally {
      bitmap.close();
    }
  }
  const { props, layer } = layerOf(kind, work, given);
  const same = shotsAmong(props);
  const gpu = await onGpu({ width, height, scale }, true, same, work);
  const forget = () => {
    if (!again) keepWarpsFound(false);
    forgetRun(gpu.device);
  };
  const banded = bandedMerges();
  try {
    forget();
    const models = lapsOf(modelRuns);
    const strokes = lapsOf(strokesPainted);
    let looked = false;
    const timing = await timeRuns(
      async () => {
        const out = await layer(gpu.input, gpu.context);
        await gpu.device.queue.onSubmittedWorkDone();
        return out;
      },
      {
        runs,
        enough: ENOUGH_MS,
        after: async (out) => {
          // Once, on the warm-up's.
          if (!looked) {
            looked = true;
            passthrough = await samePictures(gpu.device, gpu.input, out);
          }
          if (out !== gpu.input) closePicture(gpu.device, out);
          models.lap();
          strokes.lap();
          forget();
        },
      },
    );
    let empty: number | undefined;
    if (work?.empty) {
      const left = gpuLayer(kind, { ...props, ...work.empty });
      const out = await left?.(gpu.input, gpu.context);
      if (!out) throw new Error(`"${kind}" has no GPU renderer yet.`);
      const [clear] = await runCountPass(gpu.device, CLEAR_PIXELS, out);
      empty = clear / (out.width * out.height);
      if (out !== gpu.input) closePicture(gpu.device, out);
    }
    return {
      timing,
      passthrough,
      ...(models.laps.some(Boolean) ? { models: models.laps } : {}),
      ...(strokes.laps.some(Boolean) ? { strokes: strokes.laps } : {}),
      ...(same.length
        ? { shots: { given: same.length + 1, own: gpu.own } }
        : {}),
      ...(kind === 'stack' ? { banded: bandedMerges() > banded } : {}),
      ...(empty === undefined ? {} : { empty }),
    };
  } finally {
    keepWarpsFound(true);
    gpu.close();
    // Up to 8 GiB of shots: not left in the pool for the next row's time.
    if (kind === 'stack') emptyPool();
  }
}

/**
 * One run of a layer looked into, after a warm-up: the GPU's time by kernel
 * and the CPU's gaps (`bench-passes.ts`). On a device of its own, opened
 * with `timestamp-query`; null where the adapter has none.
 */
async function layerPasses(input: Omit<LayerInput, 'engine' | 'runs'>) {
  const { kind, given, work: named, width, height, scale = 1 } = input;
  openWith(['timestamp-query']);
  try {
    const old = await gpuDevice();
    old.destroy();
    await old.lost;
    // Its loss is heard in a task of its own; the next one asked is new.
    await new Promise((done) => setTimeout(done, 0));
    const device = await gpuDevice();
    if (!device.features.has('timestamp-query')) return null;
    // The table's own row: the same picture and settings, what a run kept
    // forgotten before each.
    const work = workOf(kind, named);
    const { props, layer } = layerOf(kind, work, given);
    const gpu = await onGpu(
      { width, height, scale },
      true,
      shotsAmong(props),
      work,
    );
    const run = async () => {
      forgetRun(device);
      const out = await layer(gpu.input, gpu.context);
      await device.queue.onSubmittedWorkDone();
      if (out !== gpu.input) closePicture(device, out);
    };
    try {
      await run();
      const watch = watchPasses(device);
      await run();
      return await watch.stop();
    } finally {
      gpu.close();
    }
  } finally {
    openWith([]);
  }
}

/**
 * What a row asks of the GPU (`bench-submits.ts`): the longest submit of
 * each of its runs as the layer hands them over, and with each handed over
 * once the one before is done (`apart`: its own time alone); of these the
 * longest by its median over the runs; and what a run submits and reads back.
 */
type LayerAsks = Omit<SubmitsSeen, 'longest'> & {
  longest: number[];
  apart: number[];
  byMedian: Hold | null;
  /**
   * As many runs again, each submit apart, each run once the GPU was asked
   * nothing for `ms`: macOS may have taken back the memory of a picture
   * left alone, which the next submit to write it then waits for. Runs one
   * after another leave none alone.
   */
  rested?: { ms: number; apart: number[]; byMedian: Hold | null };
};

/**
 * `runs` runs of a layer watched each way, after `warmups`, nothing kept
 * from one to the next; then as many again, each after `rest` ms.
 */
async function layerAsks({
  kind,
  runs,
  warmups = 1,
  rest = 0,
  given,
  work: named,
  width,
  height,
  scale = 1,
}: Omit<LayerInput, 'engine' | 'again'> & {
  warmups?: number;
  rest?: number;
}): Promise<LayerAsks> {
  const work = workOf(kind, named);
  const { props, layer } = layerOf(kind, work, given);
  const { device, input, context, close } = await onGpu(
    { width, height, scale },
    true,
    shotsAmong(props),
    work,
  );
  const longest: number[] = [];
  const longestApart: number[] = [];
  const holds: Hold[][] = [];
  const watched = async (apart: boolean) => {
    forgetRun(device);
    const watch = watchSubmits(device, apart);
    const made = await layer(input, context);
    const seen = await watch.stop();
    if (made !== input) closePicture(device, made);
    return { ...seen, holds: watch.holds() };
  };
  try {
    for (let run = 0; run < warmups; run++) await watched(false);
    let seen = { submits: 0, readBytes: 0, reads: 0, largestRead: 0 };
    for (let run = 0; run < runs; run++) {
      const { longest: most, holds: _, ...counted } = await watched(false);
      const alone = await watched(true);
      longest.push(most);
      longestApart.push(alone.longest);
      holds.push(alone.holds);
      seen = counted;
    }
    const rested: Awaited<ReturnType<typeof watched>>[] = [];
    for (let run = 0; rest && run < runs; run++) {
      await device.queue.onSubmittedWorkDone();
      await new Promise((done) => setTimeout(done, rest));
      rested.push(await watched(true));
    }
    return {
      longest,
      apart: longestApart,
      byMedian: longestByMedian(holds),
      ...seen,
      ...(rest
        ? {
            rested: {
              ms: rest,
              apart: rested.map(({ longest: most }) => most),
              byMedian: longestByMedian(rested.map((each) => each.holds)),
            },
          }
        : {}),
    };
  } finally {
    close();
  }
}

type ChainResult = {
  layers: string[];
  timing: Timing;
  /** GPU: the photo put on the GPU, once when it opens. */
  upload?: Timing;
  /** GPU, when asked: the most the device held while computing the chain once, the texture pool emptied first. */
  memory?: GpuMemory & { pooledBytes: number };
};

/**
 * The typical chain end to end, from the photo to its result. None of its
 * layers reads another photo, so the GPU side holds only this one.
 */
async function chainTime({
  engine,
  runs,
  width,
  height,
  scale = 1,
  memory = false,
}: Sized & {
  engine: Engine;
  runs: number;
  memory?: boolean;
}): Promise<ChainResult> {
  const chain = chainOf();
  const layers = chain.map(({ kind }) => kind);
  if (engine === 'canvas') {
    const bitmap = await canvasPhoto(width, height);
    try {
      const timing = await timeRuns(() => canvasChain(bitmap, chain, scale), {
        runs,
        after: (made) => {
          if (made !== bitmap) made.close();
        },
      });
      return { layers, timing };
    } finally {
      bitmap.close();
    }
  }
  const at = { width, height, scale };
  const gpu = await onGpu(at, false);
  let timing: Timing;
  let upload: Timing;
  try {
    timing = await timeRuns(
      () => {
        // The chain computed whole: nothing drawn is kept from a run before.
        forgetKeptDrawings();
        return gpuChain(gpu.device, gpu.input, chain, gpu.context);
      },
      {
        runs,
        after: (out) => {
          if (out !== gpu.input) closePicture(gpu.device, out);
        },
      },
    );
    const bitmap = pictureOf(width, height);
    upload = await timeRuns(
      async () => {
        const picture = pictureOfBitmap(gpu.device, bitmap);
        await gpu.device.queue.onSubmittedWorkDone();
        return picture;
      },
      { runs, after: (picture) => closePicture(gpu.device, picture) },
    );
  } finally {
    gpu.close();
  }
  if (!memory) return { layers, timing, upload };
  // Metered from nothing: the pool's kept pictures freed, so each one the
  // chain holds is made while metered.
  emptyPool();
  await gpu.device.queue.onSubmittedWorkDone();
  const meter = meterDevice(gpu.device);
  try {
    const fresh = await onGpu(at, false);
    const out = await gpuChain(fresh.device, fresh.input, chain, fresh.context);
    if (out !== fresh.input) closePicture(fresh.device, out);
    fresh.close();
    return {
      layers,
      timing,
      upload,
      memory: { ...meter.read(), pooledBytes: pooledPictureBytes() },
    };
  } finally {
    meter.stop();
  }
}

/**
 * The bench's photo opened in the engine as the editor opens one
 * (`openPhoto`), for the pipeline to compute its steps; `close` drops it.
 */
async function openedPhoto(width: number, height: number) {
  const id = `bench photo ${width}x${height}`;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  await openPhoto(id, await canvas.convertToBlob({ type: 'image/png' }));
  const photo = photos.get(id);
  if (!photo) throw new Error('The bench photo did not open.');
  return {
    photo,
    close() {
      drop(photo);
      photos.delete(id);
    },
  };
}

/**
 * Runs of the photo's steps through the pipeline itself, one layer a step
 * (`layersOf(run)`, a value moved each run), to a frame for the screen:
 * on the preview (`previewAt`, `live`) or at full size (`pixelsAt`). What
 * it keeps from run to run is what the editor keeps: the steps under the
 * moved one and what is drawn from values alone (drawn on the warm-up);
 * each step computed makes its thumbnail, as its report does.
 */
async function pipelineTimes(
  photo: PhotoState,
  layersOf: (run: number) => ChainLayer[],
  runs: number,
  live: boolean,
): Promise<Timing> {
  const device = await gpuDevice();
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  forgetKeptDrawings();
  return timeRuns(
    async (run) => {
      photo.jobs = layersOf(run).map(({ kind, props }, index) => ({
        id: `step ${index}`,
        enabled: true,
        layers: [{ id: `layer ${index}`, kind, props }],
      }));
      photo.chains = chainsOf(photo.jobs);
      const last = photo.jobs.length - 1;
      const node = live
        ? await previewAt(photo, last, work)
        : await pixelsAt(photo, last, work);
      const frame = await reading([node.surface], async () =>
        screenFrame(device, surfacePicture(node.surface), SCREEN_SIDE),
      );
      // The output waits for every step's report, as a run's does (`run`).
      await Promise.all(
        photo.jobs.map((job) => photo.steps.get(job.id)?.report),
      );
      await device.queue.onSubmittedWorkDone();
      return frame;
    },
    { runs, after: (frame) => frame.close() },
  );
}

/** Where a settle's time goes, in ms (`settleBreakdown`). */
type SettleBreakdown = {
  /** One run after the timed ones, waited on part by part. */
  parts: {
    /** The steps computed, the GPU done with them (their thumbnails' pictures too). */
    steps: number;
    /** Then their thumbnails read back and encoded. */
    thumbnails: number;
    /** Then the frame for the screen. */
    frame: number;
  };
  /**
   * Each step computed on its own on the one under it, kept: its layer's
   * pass, mask, blend and thumbnail picture at full size, waited on, and
   * what of the photo went to the scratch meanwhile. Adjustments in a row
   * are one pass in a settle, so these sum to more than it. A settle's
   * from the bottom alone.
   */
  each?: ({ kind: string; ms: number } & Written)[];
};

/** What went to the scratch, begun while a step was computed: files, how long their writes took together, and those refused. */
type Written = { writes: number; writeMs: number; refused: number };

/** Counts the worker's writes to its scratch until `stop`; `lap` gives those begun since the last, filled in as they end. */
function watchScratch() {
  const scratch = scratchNow();
  let now: Written = { writes: 0, writeMs: 0, refused: 0 };
  const lap = () => {
    const last = now;
    now = { writes: 0, writeMs: 0, refused: 0 };
    return last;
  };
  if (!scratch) return { lap, stop: async () => {} };
  const { write } = scratch;
  const going = new Set<Promise<unknown>>();
  scratch.write = (data) => {
    const into = now;
    const began = performance.now();
    into.writes++;
    const done = write.call(scratch, data).then((name) => {
      going.delete(done);
      into.writeMs += Math.round(performance.now() - began);
      if (name === null) into.refused++;
      return name;
    });
    going.add(done);
    return done;
  };
  return {
    lap,
    async stop() {
      scratch.write = write;
      await Promise.all(going);
    },
  };
}

type Dragged = keyof typeof DRAGGED;

type SliderResult = {
  /** The preview the drag computes on: the photo's 2048 px copy, the scale its layers see. */
  preview: { width: number; height: number; scale: number };
  /** The layer moved. */
  dragged: string;
  /**
   * From a value changed to a frame for the screen: on the preview (the
   * live path), or at full size, once the drag stops (the frame shrunk to
   * `SCREEN_SIDE`).
   */
  timing: Timing;
  /** The GPU's, one more run part by part. */
  breakdown?: SettleBreakdown;
};

/**
 * Where a run of `layers` goes (`SettleBreakdown`): a drag's frame on the
 * preview (`live`) or a settle at full size, on the photo as the timed
 * runs left it (what is drawn from values kept); `stepwise`, each step on
 * its own too.
 */
async function runBreakdown(
  photo: PhotoState,
  layers: ChainLayer[],
  live: boolean,
  stepwise: boolean,
): Promise<SettleBreakdown> {
  const device = await gpuDevice();
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const set = (each: ChainLayer[]) => {
    photo.jobs = each.map(({ kind, props }, index) => ({
      id: `step ${index}`,
      enabled: true,
      layers: [{ id: `layer ${index}`, kind, props }],
    }));
    photo.chains = chainsOf(photo.jobs);
  };
  const last = layers.length - 1;
  set(layers);
  let at = performance.now();
  const lap = () => {
    const now = performance.now();
    const ms = Math.round((now - at) * 10) / 10;
    at = now;
    return ms;
  };
  const node = live
    ? await previewAt(photo, last, work)
    : await pixelsAt(photo, last, work);
  await device.queue.onSubmittedWorkDone();
  const steps = lap();
  await Promise.all(photo.jobs.map((job) => photo.steps.get(job.id)?.report));
  const thumbnails = lap();
  const frame = await reading([node.surface], async () =>
    screenFrame(device, surfacePicture(node.surface), SCREEN_SIDE),
  );
  await device.queue.onSubmittedWorkDone();
  frame.close();
  const parts = { steps, thumbnails, frame: lap() };
  if (!stepwise) return { parts };
  // Each on its own: the bottom changed again, then step by step up.
  set([
    { ...layers[0], props: slid(layers[0].kind, layers[0].props, 99) },
    ...layers.slice(1),
  ]);
  const each: { kind: string; ms: number; written: Written }[] = [];
  const scratch = watchScratch();
  try {
    for (let index = 0; index <= last; index++) {
      lap();
      await pixelsAt(photo, index, work);
      await device.queue.onSubmittedWorkDone();
      each.push({
        kind: layers[index].kind,
        ms: lap(),
        written: scratch.lap(),
      });
    }
    await Promise.all(photo.jobs.map((job) => photo.steps.get(job.id)?.report));
  } finally {
    await scratch.stop();
  }
  return {
    parts,
    each: each.map(({ written, ...step }) => ({ ...step, ...written })),
  };
}

/**
 * A slider dragged on the chain's lowest or highest adjustment: what is
 * under it computed once (the pipeline keeps it), then each run the layer
 * with a new value and every layer above it, and a frame for the screen.
 * What a layer or mask draws from its values alone is drawn on the first
 * run and laid on again after, as the pipeline keeps it
 * (`gpu/paint/kept-drawings.ts`). One of the four rows a call (the lowest or the
 * highest, dragged or let go), so each has the machine as it was then.
 */
async function sliderTime({
  engine,
  runs,
  width,
  height,
  live,
  at: end,
}: {
  engine: Engine;
  runs: number;
  width: number;
  height: number;
  live: boolean;
  at: Dragged;
}): Promise<SliderResult> {
  const scale = previewScaleOf({ width, height });
  const preview = { ...scaledSize({ width, height }, scale), scale };
  const chain = chainOf();
  const from = DRAGGED[end];
  const below = chain.slice(0, from);
  const above = chain.slice(from + 1);
  const { kind, props } = chain[from];
  const runOf = (run: number) => [
    { kind, props: slid(kind, props, run) },
    ...above,
  ];
  if (engine === 'gpu') {
    const opened = await openedPhoto(width, height);
    try {
      const timing = await pipelineTimes(
        opened.photo,
        (run) => [...below, ...runOf(run)],
        runs,
        live,
      );
      const breakdown = await runBreakdown(
        opened.photo,
        [...below, ...runOf(runs + 1)],
        live,
        !live && end === 'bottom',
      );
      return { preview, dragged: kind, timing, breakdown };
    } finally {
      opened.close();
    }
  }
  const at: Sized = live ? preview : { width, height };
  const bitmap = await canvasPhoto(at.width, at.height);
  const under = await canvasChain(bitmap, below, at.scale ?? 1);
  try {
    const timing = await timeRuns(
      async (run) => {
        const done = await canvasChain(under, runOf(run), at.scale ?? 1);
        const frame = await canvasCopyOf(done, SCREEN_SIDE);
        if (done !== under) done.close();
        return frame;
      },
      { runs, after: (frame) => frame.close() },
    );
    return { preview, dragged: kind, timing };
  } finally {
    if (under !== bitmap) under.close();
    bitmap.close();
  }
}

/** The files an export writes: an 8-bit JPEG at the default quality, a 16-bit TIFF. */
const EXPORTS = {
  jpeg: { ...DEFAULT_OUTPUT, format: 'image/jpeg' },
  tiff16: { ...DEFAULT_OUTPUT, format: 'image/tiff', depth: 16 as const },
};

type ExportResult = Record<
  keyof typeof EXPORTS,
  { timing: Timing; bytes: number; note?: string }
>;

/** Writing the photo's result as each file (`EXPORTS`), from the result as the engine holds it. */
async function exportTime({
  engine,
  runs,
  width,
  height,
}: {
  engine: Engine;
  runs: number;
  width: number;
  height: number;
}): Promise<ExportResult> {
  const bitmap = await canvasPhoto(width, height);
  const device = engine === 'gpu' ? await gpuDevice() : null;
  const picture = device ? pictureOfBitmap(device, bitmap) : null;
  await device?.queue.onSubmittedWorkDone();
  try {
    const out = {} as ExportResult;
    for (const [name, settings] of Object.entries(EXPORTS)) {
      let last: { size: number; note?: string } = { size: 0 };
      const timing = await timeRuns(
        async () => {
          const file =
            device && picture
              ? await encodePicture(device, picture, settings, 'image/png')
              : await encodeBitmap(bitmap, settings, 'image/png');
          last = { size: file.blob.size, note: file.note };
        },
        { runs },
      );
      out[name as keyof ExportResult] = {
        timing,
        bytes: last.size,
        ...(last.note ? { note: last.note } : {}),
      };
    }
    return out;
  } finally {
    if (device && picture) closePicture(device, picture);
    bitmap.close();
  }
}

/** G5's hooks, by name, for `bench-gates.ts`. */
export const PERFORMANCE_GATES = {
  'performance-plan': async () => plan(),
  'performance-layer': layerTime,
  'performance-passes': layerPasses,
  'performance-asks': layerAsks,
  'performance-chain': chainTime,
  'performance-slider': sliderTime,
  'performance-export': exportTime,
};
