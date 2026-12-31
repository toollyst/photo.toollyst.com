import { encodeTip } from '../../core/brush/brush-tip';
import { isDistorted, pictureMap } from '../../core/place/placement';
import type { Size, Stroke } from '../../core/types';
import { getLayerSpec } from '../../layers';
import type { ArtSources } from '../../layers/brushes';
import { layerSchema } from '../../layers/define';
import { dimensionDrawing } from '../../layers/dimension/gpu';
import { graphDrawing } from '../../layers/graph/gpu';
import { boxCover, fittedMap } from '../../layers/image/gpu';
import { painting } from '../../layers/paint/gpu';
import { pathDrawing } from '../../layers/path/gpu';
import { shapeDrawing } from '../../layers/shape/gpu';
import { symbolsDrawing } from '../../layers/symbols/gpu';
import { textDrawing } from '../../layers/text/gpu';
import { normalizeProps } from '../../schema';
import { assetPixels, setAsset } from '../assets';
import { createCanvas } from '../canvas';
import { CoverCanvas, type Drawing, type DrawSink } from '../drawing';
import { ExactDrawing } from '../drawing-exact';
import { exactMapped } from '../exact';
import { type FacePaging, pageFaces } from '../face-pages';
import { gpuDevice } from '../gpu/device';
import { closePicture, floatsOf, pictureOfBitmap } from '../gpu/picture';
import { meshOf } from '../gpu/resample';
import { over } from '../style-exact';
import { bmpOf } from './bench-bmp';
import type { Floats } from './bench-exact-geometry';
import {
  BENCH_LAYER,
  BENCH_SHAPES,
  benchArtOf,
  layerApart,
  OTHER_PHOTO,
  otherPhotoOf,
  pictureOf,
  shownApart,
} from './bench-pictures';

/*
 * Worker only. The drawing layers (docs/high-bit-pipeline.md P5) in the
 * benches: the Pixels layer's pixels (an asset the worker holds), what the
 * pictures' layers give worked out exactly (`DRAWING_PICTURES`, for
 * `exact-layers`), and the shapes', paths', text's and brushes' cases
 * compared three ways (`parityDrawing`, the part `drawing`): the GPU
 * against the same drawing laid on exactly in floats (`drawing-exact.ts`,
 * the same coverage), and the GPU against the 8-bit engine.
 */

type Props = Record<string, unknown>;

/** The id of the bench's Pixels layer's pixels. */
export const BENCH_PIXELS = 'bench-pixels';

let pixels: { blob: Blob; floats: Floats } | null = null;

/**
 * The bench's Pixels layer's pixels: another photo (`otherPhotoOf`), as
 * a picture file the worker decodes as it decodes any asset, and as the
 * straight floats it holds.
 */
function benchPixels() {
  if (!pixels) {
    const bitmap = otherPhotoOf(640, 500);
    const { width, height } = bitmap;
    const [, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    pixels = {
      blob: new Blob([bmpOf(width, height, data)], { type: 'image/bmp' }),
      floats: {
        data: Float32Array.from(data, (v) => v / 255),
        width,
        height,
      },
    };
  }
  return pixels;
}

/** Lets the worker hold what a layer is benched with: the Pixels layer's pixels (a video's frame too). */
export function holdDrawingAssets(kind: string) {
  if (kind === 'bitmap' || kind === 'video') {
    setAsset(BENCH_PIXELS, benchPixels().blob);
  }
}

/** Settings the drawing layers are benched with, besides their numbers. */
export const DRAWING_GIVEN: Record<string, Props> = {
  bitmap: {
    asset: BENCH_PIXELS,
    placement: { x: 0.12, y: 0.1, width: 0.5, height: 0.7, rotation: 11 },
  },
  // A video's frame is placed as Pixels are: the same pixels.
  video: {
    asset: BENCH_PIXELS,
    placement: { x: 0.12, y: 0.1, width: 0.5, height: 0.7, rotation: 11 },
  },
  image: { photos: [OTHER_PHOTO] },
  paint: {
    strokes: [
      {
        erase: false,
        size: 6,
        soft: 50,
        color: '#e04020',
        points: [0.1, 0.2, 0.5, 0.7, 0.9, 0.3],
      },
      {
        erase: false,
        size: 10,
        color: '#2060ff',
        points: [0.2, 0.8, 0.8, 0.15],
        brush: { hardness: 40, spacing: 10, opacity: 80 },
      },
    ],
  },
};

/** A small sampled tip: a ring, darker toward its middle line. */
const RING_TIP = encodeTip({
  width: 11,
  height: 9,
  data: Uint8Array.from({ length: 99 }, (_, i) => {
    const d = Math.hypot((i % 11) - 5, Math.floor(i / 11) - 4);
    return Math.round(255 * Math.max(0, 1 - Math.abs(d - 3) / 1.5));
  }),
});

/** A stroke across the picture: 0–1 points, a size in % of its shorter side. */
const across = (
  points: number[],
  size: number,
  color: string,
  more: Partial<Stroke> = {},
): Stroke => ({ erase: false, size, color, points, ...more });

/** Two strokes under the ones a case is about, for them to blend with, take away or pick up. */
const UNDER: Stroke[] = [
  across([0.05, 0.3, 0.95, 0.45], 14, '#f0c020'),
  across([0.3, 0.05, 0.6, 0.95], 10, '#20a060cc', {
    brush: { hardness: 70, spacing: 15 },
  }),
];

/** A picture as its parity case works it out: the layer's settings, the picture, its size, another photo. */
type Exact = (
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  other: Floats,
  scale: number,
) => Float32Array | Promise<Float32Array>;

/** `top` (straight floats) over `source`, as the engine lays an overlay layer: its opacity and blend. */
export function laidOver(
  props: Props,
  source: Float32Array,
  top: Float32Array,
  size: Size,
) {
  return over(
    { data: source, ...size },
    { data: top, ...size },
    Number(props.opacity),
    String(props.blend),
  ).data;
}

/** A picture placed as `placedPicture` places it, through the same mesh in floats. */
export function placedExactly(
  picture: Floats,
  map: (s: number, t: number) => [number, number],
  size: Size,
  least: number | null,
) {
  const mesh = meshOf(map, size, least);
  if (!mesh) return new Float32Array(size.width * size.height * 4);
  return exactMapped(
    picture.data,
    picture.width,
    picture.height,
    mesh.points,
    mesh.cells,
    size,
    least === null,
  );
}

const bitmapExact: Exact = (props, source, width, height) => {
  const size = { width, height };
  const placement = props.placement as Parameters<typeof pictureMap>[0];
  const { floats } = benchPixels();
  const distorted = isDistorted(placement);
  const top = placedExactly(
    floats,
    pictureMap(placement, size),
    size,
    distorted ? (placement.warp ? 16 : 4) : null,
  );
  return laidOver(props, source, top, size);
};

const imageExact: Exact = (props, source, width, height, other) => {
  const size = { width, height };
  const placement = props.placement as Parameters<typeof pictureMap>[0];
  if (isDistorted(placement)) {
    const warp = placement.warp ? 16 : 4;
    const top = placedExactly(other, pictureMap(placement, size), size, warp);
    return laidOver(props, source, top, size);
  }
  const top = placedExactly(
    other,
    fittedMap(placement, size, other, props.fit as 'contain'),
    size,
    null,
  );
  if (props.fit === 'cover') {
    const cover = boxCover(placement, size);
    const context = cover?.canvas.getContext('2d');
    const alpha = context?.getImageData(0, 0, width, height).data;
    for (let i = 3; i < top.length; i += 4) {
      top[i] *= alpha ? alpha[i] / 255 : 0;
    }
  }
  return laidOver(props, source, top, size);
};

/**
 * The paint layer's strokes laid on exactly (`drawing-exact.ts`: the same
 * coverage and dabs, in floats on the CPU), over the picture.
 */
const paintExact: Exact = async (props, source, width, height) => {
  const size = { width, height };
  const sink = new ExactDrawing(width, height);
  await painting(
    size,
    props as never,
    async () => source,
  )(sink, new CoverCanvas(width, height));
  return laidOver(props, source, sink.finish(), size);
};

/** A drawing (its `gpu.ts`'s own) laid on exactly (`drawing-exact.ts`: the same coverage, in floats on the CPU), over the picture. */
function drawnExactly(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  drawing: Drawing,
) {
  const sink = new ExactDrawing(width, height);
  drawing(sink, new CoverCanvas(width, height));
  return laidOver(props, source, sink.finish(), { width, height });
}

const dimensionExact: Exact = async (
  props,
  source,
  width,
  height,
  _other,
  scale,
) =>
  drawnExactly(
    props,
    source,
    width,
    height,
    await dimensionDrawing({ width, height }, props as never, scale),
  );

const graphExact: Exact = async (props, source, width, height) =>
  drawnExactly(
    props,
    source,
    width,
    height,
    await graphDrawing({ width, height }, props as never),
  );

/** The symbols' copies of the bench's other layer (`benchArtOf`), laid on exactly. */
const symbolsExact: Exact = async (props, source, width, height) => {
  const size = { width, height };
  return drawnExactly(
    props,
    source,
    width,
    height,
    await symbolsDrawing(size, props as never, {
      art: (id) => benchArtOf(id, size),
    }),
  );
};

/** A box most cases move: turned, a part past the edge. */
const MOVED = { x: 0.15, y: 0.2, width: 0.55, height: 0.5, rotation: 14 };

/**
 * The pictures' layers worked out exactly (`bench.ts`'s `exact-layers`):
 * placed through the same mesh in floats, cut to their box as the canvas
 * clips. The 8-bit engine draws them by the canvas's own smoothing, so
 * it is only reported. And the paint layer's strokes, laid on exactly:
 * the 8-bit engine lays them on bytes (`layStroke`) and holds a soft
 * stroke's blurred color premultiplied in them. And the drawing layers the
 * 8-bit engine draws on one canvas the picture's size (dimension, graph,
 * symbols), laid on exactly from the same coverage; `onCpu` reports the
 * 8-bit engine and the exact drawing again with every canvas on the CPU
 * (`drawOnCpu`), one rasteriser for both, so what is left is how each
 * lays the coverage on.
 */
export const DRAWING_PICTURES: Record<
  string,
  { cases: Props[]; picture: Exact; onCpu?: boolean }
> = {
  bitmap: {
    cases: [
      {},
      // Just merged: at its own size, on whole pixels.
      {
        // On `exact-layers`' 768 × 512 picture.
        placement: {
          x: 37 / 768,
          y: 21 / 512,
          width: 352 / 768,
          height: 400 / 512,
          rotation: 0,
        },
      },
      { placement: { ...MOVED, x: -0.2, width: 1.3, height: 1.4, skewX: 12 } },
      { placement: { ...MOVED, width: 0.2, height: 0.15, flipX: true } },
      { placement: { ...MOVED, corners: [0.1, 0, 0.9, 0.2, 1, 1, 0, 0.8] } },
    ],
    picture: bitmapExact,
  },
  // A video's frame, placed as Pixels are (`video/gpu.ts` is `gpuBitmap`).
  video: {
    cases: [
      {},
      { placement: { ...MOVED, width: 0.3, height: 0.25, flipY: true } },
      { placement: { ...MOVED, corners: [0, 0.1, 1, 0, 0.9, 1, 0.05, 0.85] } },
    ],
    picture: bitmapExact,
  },
  image: {
    cases: [
      {},
      { placement: MOVED, fit: 'cover' },
      { placement: { ...MOVED, skewY: 10, flipY: true }, fit: 'stretch' },
      { placement: { ...MOVED, width: 1.4, height: 1.2, x: -0.3 } },
      { placement: { ...MOVED, corners: [0, 0.1, 1, 0, 0.8, 1, 0.1, 0.9] } },
    ],
    picture: imageExact,
  },
  paint: {
    cases: [
      {},
      {
        strokes: [
          ...UNDER,
          across([0.1, 0.6, 0.9, 0.2], 8, '#3050ff', {
            brush: { blend: 'multiply', hardness: 50, spacing: 10 },
          }),
          across([0.5, 0.1, 0.45, 0.9], 6, '#000000', {
            erase: true,
            brush: { hardness: 60, spacing: 10, opacity: 60 },
          }),
        ],
      },
      {
        strokes: [
          across([0.15, 0.85, 0.85, 0.1], 9, '#3080ff99', { soft: 70 }),
          across([0.6, 0.4], 12, '#20e0a0', { soft: 30 }),
          across([0.05, 0.5, 0.95, 0.5], 5, '#000000', {
            erase: true,
            soft: 40,
          }),
        ],
      },
    ],
    picture: paintExact,
  },
  // Arrowheads' tips and words as their letters' outlines (the stand-in
  // font's boxes), on the bench's own numbers (lines 1.5 % wide, a
  // decimal, a scale of 25,000).
  dimension: {
    cases: [
      {},
      { dimension: 'angular', ends: 'open' },
      { ends: 'dot', textPosition: 'below', direction: 'vertical' },
    ],
    picture: dimensionExact,
    onCpu: true,
  },
  graph: {
    cases: [{}, { graph: 'line' }, { graph: 'pie' }],
    picture: graphExact,
    onCpu: true,
  },
  // Three copies of the bench's other layer (`COPIES_GIVEN`), one at 70 %
  // tinted; then a big half see-through copy over a small one.
  symbols: {
    cases: [
      {},
      {
        instances: [
          { x: 0.3, y: 0.4, size: 25, rotation: -20, opacity: 100 },
          { x: 0.5, y: 0.5, size: 60, rotation: 10, opacity: 50 },
        ],
      },
    ],
    picture: symbolsExact,
    onCpu: true,
  },
};

/** What a drawing layer draws to a sink; a paint layer may read back what it has drawn. */
type Drawn = (sink: DrawSink, cover: CoverCanvas) => void | Promise<void>;

/**
 * What each drawing layer draws, said to a sink (its `gpu.ts`'s own);
 * `under` gives what is under the layer, straight floats.
 */
const DRAWINGS: Record<
  string,
  (
    image: Size,
    props: never,
    context: ArtSources,
    under: () => Promise<Float32Array>,
  ) => Promise<Drawn>
> = {
  shape: shapeDrawing,
  path: pathDrawing,
  text: async (image, props) => (await textDrawing(image, props)) ?? (() => {}),
  paint: async (image, props, _, under) => painting(image, props, under),
};

/** A square with a square hole in it (as 0–1 of the box), and a curve across. */
const HOLED = [
  {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  },
  {
    closed: true,
    points: [
      { x: 0.25, y: 0.25 },
      { x: 0.75, y: 0.25 },
      { x: 0.75, y: 0.75 },
      { x: 0.25, y: 0.75 },
    ],
  },
];
const OPEN = [
  {
    closed: false,
    points: [
      { x: 0, y: 0.8 },
      { x: 0.4, y: 0.1, in: { x: 0.1, y: 0.1 }, out: { x: 0.7, y: 0.1 } },
      { x: 1, y: 0.9 },
    ],
  },
];

/**
 * `count` freeform points close together in the middle of the box, a
 * little spread each, seeded: what a 256 grid cannot hold apart.
 */
function closePoints(count: number) {
  let seed = 3;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const byte = () =>
    Math.floor(random() * 256)
      .toString(16)
      .padStart(2, '0');
  return Array.from({ length: count }, () => ({
    x: 0.3 + random() * 0.4,
    y: 0.3 + random() * 0.4,
    color: `#${byte()}${byte()}${byte()}`,
    spread: random() * 8,
  }));
}

/** How a 3D case's faces are drawn (`pageFaces`), and whether it is held to them laid one by one too. */
type Faces = Partial<FacePaging> & { alone?: true };

/**
 * The drawing layers' cases, by name (`kind …`): their settings over the
 * defaults. Each is drawn by both engines and exactly.
 */
export const DRAWING_CASES: Record<string, [string, Props, Faces?]> = {
  'shape rect': ['shape', {}],
  'shape ellipse outlined': [
    'shape',
    { shape: 'ellipse', fill: '#e03050', strokeWidth: 2, stroke: '#203080' },
  ],
  'shape star see-through, turned, slanted': [
    'shape',
    {
      shape: 'star',
      fill: '#30a0ff99',
      placement: { ...MOVED, skewX: 15 },
    },
  ],
  'shape rounded, dashed outside': [
    'shape',
    {
      radius: 20,
      strokeWidth: 3,
      strokeAlign: 'outside',
      dash: 'dashed',
      stroke: '#ffcc00',
      fill: '#4060a0',
    },
  ],
  'shape polygon, outline inside': [
    'shape',
    {
      shape: 'polygon',
      points: 7,
      strokeWidth: 4,
      strokeAlign: 'inside',
      stroke: '#00a060',
      fill: '#202020',
      placement: { ...MOVED, flipX: true },
    },
  ],
  'shape line': ['shape', { shape: 'line', strokeWidth: 2, stroke: '#a02080' }],
  'shape linear gradient': [
    'shape',
    {
      fillStyle: 'gradient',
      fill: '#ff2040',
      fillEnd: '#2040ff',
      fillAngle: 30,
      placement: MOVED,
    },
  ],
  'shape radial gradient, focus, stops': [
    'shape',
    {
      shape: 'ellipse',
      fillStyle: 'radial',
      fill: '#102060',
      fillEnd: '#f0f0ff',
      fillStops: [{ at: 40, color: '#ffee00' }],
      fillCenterX: 40,
      fillFocusX: 45,
      fillFocusY: -30,
      placement: { ...MOVED, skewY: 12 },
    },
  ],
  'shape gradient, see-through stop': [
    'shape',
    {
      fillStyle: 'gradient',
      fill: '#30c060',
      fillEnd: 'transparent',
      fillAngle: 120,
    },
  ],
  'shape pattern': [
    'shape',
    {
      fillStyle: 'pattern',
      fillPattern: 'checker',
      fill: '#203040',
      fillPatternBackground: '#f0e0d0',
      fillPatternSize: 6.25,
      fillPatternAngle: 20,
      placement: MOVED,
    },
  ],
  // Its background see-through, as a pattern fill's is by default.
  'shape pattern, see-through': [
    'shape',
    {
      fillStyle: 'pattern',
      fillPattern: 'waves',
      fill: '#d04020',
      fillPatternSize: 6.25,
      placement: MOVED,
    },
  ],
  'shape gradient outline': [
    'shape',
    {
      shape: 'ellipse',
      strokeWidth: 3,
      stroke: '#ff8000',
      strokeGradient: 'within',
      strokeGradientEnd: '#8000ff',
      fill: 'transparent',
    },
  ],
  'shape freeform, few points, turned': [
    'shape',
    {
      fillStyle: 'freeform',
      fillPoints: [
        { x: 0.1, y: 0.2, color: '#ff2040', spread: 40 },
        { x: 0.85, y: 0.15, color: '#20c0ff', spread: 60 },
        { x: 0.5, y: 0.9, color: '#ffe020', spread: 25 },
        { x: 0.45, y: 0.45, color: '#102060', spread: 10 },
      ],
      placement: MOVED,
    },
  ],
  'shape freeform, 300 close points': [
    'shape',
    {
      fillStyle: 'freeform',
      fillPoints: closePoints(300),
      placement: { x: 0.05, y: 0.05, width: 0.9, height: 0.9, rotation: 0 },
    },
  ],
  'shape freeform lines, slanted': [
    'shape',
    {
      shape: 'ellipse',
      fillStyle: 'freeform',
      fillPoints: [
        { x: 0.1, y: 0.2, color: '#ff0000', spread: 15, line: 0 },
        { x: 0.5, y: 0.35, color: '#00ff00', spread: 30, line: 0 },
        { x: 0.9, y: 0.2, color: '#0000ff', spread: 15, line: 0 },
        { x: 0.2, y: 0.85, color: '#ffffff', spread: 20, line: 1 },
        { x: 0.8, y: 0.8, color: '#202020', spread: 5, line: 1 },
        { x: 0.5, y: 0.6, color: '#ff00ff', spread: 50 },
      ],
      placement: { ...MOVED, skewX: 15, flipY: true },
    },
  ],
  'shape freeform see-through': [
    'shape',
    {
      shape: 'star',
      fillStyle: 'freeform',
      fillPoints: [
        { x: 0.2, y: 0.3, color: '#ff804099', spread: 50 },
        { x: 0.8, y: 0.3, color: '#4080ff00', spread: 50 },
        { x: 0.5, y: 0.8, color: '#20ff60', spread: 30 },
      ],
    },
  ],
  'shape appearance: moved multiply outline, fill behind': [
    'shape',
    {
      shape: 'star',
      fill: '#f0c040',
      appearance: [
        {
          type: 'stroke',
          color: '#c02060',
          width: 3,
          opacity: 70,
          blend: 'multiply',
          x: 2,
          y: 1,
        },
        { type: 'fill', color: '#2080ff', opacity: 50, behind: true, x: -3 },
      ],
    },
  ],
  // 3D: what its faces ask of the way they are laid (E-22). Many faces,
  // most of them behind others: found by small tiles, as a picture this
  // size has none hidden by the editor's.
  'shape 3D star revolved': [
    'shape',
    { shape: 'star', points: 50, threeD: 'revolve', fill: '#e0a030' },
    { tile: 4, alone: true },
  ],
  'shape 3D beveled both sides, twisted': [
    'shape',
    {
      shape: 'ellipse',
      threeD: 'extrude',
      threeDTwist: 360,
      threeDBevel: 'round',
      threeDBevelBoth: true,
      fill: '#40a0e0',
    },
    { alone: true },
  ],
  // Faces under a pixel each way.
  'shape 3D inflated, small': [
    'shape',
    {
      shape: 'ellipse',
      threeD: 'inflate',
      threeDBothSides: true,
      fill: '#c04060',
      placement: { x: 0.45, y: 0.45, width: 0.04, height: 0.05, rotation: 0 },
    },
    { alone: true },
  ],
  // A front with a hole: two loops, never wholly over what is behind it.
  'path 3D extruded, a hole': [
    'path',
    { path: HOLED, threeD: 'extrude', threeDDepth: 40, fill: '#50b070' },
  ],
  'shape 3D extruded, turned, slanted, flipped': [
    'shape',
    {
      shape: 'star',
      threeD: 'extrude',
      threeDDepth: 30,
      threeDPerspective: 60,
      fill: '#8060d0',
      placement: { ...MOVED, skewX: 15, flipX: true },
    },
  ],
  'shape 3D revolved past the edges': [
    'shape',
    {
      shape: 'ellipse',
      threeD: 'revolve',
      fill: '#d07040',
      placement: { x: -0.15, y: -0.2, width: 0.7, height: 1.1, rotation: 10 },
    },
  ],
  'shape 3D extruded, a front larger than a page': [
    'shape',
    {
      threeD: 'extrude',
      threeDDepth: 25,
      fill: '#30b0a0',
      placement: { x: 0.1, y: 0.15, width: 0.75, height: 0.6, rotation: 0 },
    },
    { side: 128 },
  ],
  'shape 3D extruded, artwork on its front': [
    'shape',
    {
      threeD: 'extrude',
      threeDDepth: 20,
      threeDArt: BENCH_SHAPES,
      fill: '#a04070',
    },
  ],
  // A picture bent round the side, kept inside what of it faces the eye.
  'shape 3D revolved, a picture round it': [
    'shape',
    {
      threeD: 'revolve',
      threeDPerspective: 40,
      threeDArt: BENCH_LAYER,
      fill: '#4070a0',
    },
  ],
  'path leaf': ['path', {}],
  'path leaf outlined, flipped, turned': [
    'path',
    {
      strokeWidth: 2,
      stroke: '#103020',
      fill: '#80c040',
      placement: {
        x: 0.3,
        y: 0.2,
        width: 0.35,
        height: 0.55,
        rotation: -15,
        flipX: true,
      },
    },
  ],
  'path holes even-odd': ['path', { path: HOLED, fill: '#c03030' }],
  'path holes filled all': [
    'path',
    { path: HOLED, fill: '#3030c0', fillRule: 'nonzero' },
  ],
  'path open, dotted': [
    'path',
    {
      path: OPEN,
      fill: 'transparent',
      strokeWidth: 1.5,
      stroke: '#ffffff',
      dash: 'dotted',
    },
  ],
  'text plain': ['text', {}],
  'text anywhere, turned, see-through': [
    'text',
    {
      position: 'free',
      placement: { ...MOVED, height: 0.2 },
      color: '#30a0ff99',
    },
  ],
  'text two lines, outlined, box behind': [
    'text',
    {
      text: 'Two lines\nof text',
      position: 'center',
      outline: '#203040',
      outlineWidth: 10,
      background: '#f0c04080',
    },
  ],
  'text styled ranges, underlined': [
    'text',
    {
      position: 'top',
      runs: [
        { start: 0, end: 4, color: '#ff4060', underline: true },
        { start: 5, end: 9, scale: 70, color: '#40ff80' },
      ],
    },
  ],
  'text vertical': [
    'text',
    { text: 'Ab 12', orientation: 'vertical', position: 'left' },
  ],
  'text gradient and moved multiply outline': [
    'text',
    {
      position: 'center',
      size: 14,
      appearance: [
        {
          type: 'fill',
          paint: 'linear',
          color: '#ff2040',
          end: '#2040ff',
          angle: 20,
        },
        {
          type: 'stroke',
          color: '#102030',
          width: 6,
          opacity: 70,
          blend: 'multiply',
          x: 3,
          y: 2,
        },
      ],
    },
  ],
  'text repeated': ['text', { repeat: true, size: 5, color: '#ffffff80' }],
  'text shadow': ['text', { shadow: true, position: 'center', size: 12 }],
  'paint plain lines, soft, a dot, see-through, erasing': [
    'paint',
    {
      strokes: [
        across([0.1, 0.2, 0.4, 0.8, 0.9, 0.6], 4, '#ff3060'),
        across([0.15, 0.85, 0.85, 0.1], 9, '#3080ff99', { soft: 70 }),
        across([0.6, 0.4], 12, '#20e0a0', { soft: 30 }),
        across([0.05, 0.5, 0.95, 0.5], 5, '#000000', {
          erase: true,
          soft: 40,
        }),
      ],
    },
  ],
  'paint round brush, jittered': [
    'paint',
    {
      strokes: [
        across([0.1, 0.3, 0.5, 0.75, 0.9, 0.2], 8, '#c03080', {
          brush: {
            hardness: 30,
            spacing: 8,
            sizeJitter: 40,
            scatter: 30,
            roundness: 45,
            angle: 30,
            opacity: 70,
          },
        }),
      ],
    },
  ],
  'paint brush blends and eraser': [
    'paint',
    {
      strokes: [
        ...UNDER,
        across([0.1, 0.6, 0.9, 0.2], 8, '#3050ff', {
          brush: { blend: 'multiply', hardness: 50, spacing: 10 },
        }),
        across([0.1, 0.2, 0.9, 0.7], 8, '#ff8040', {
          brush: { blend: 'screen', hardness: 20, spacing: 5 },
        }),
        across([0.2, 0.9, 0.8, 0.85], 12, '#8040ff', {
          brush: { blend: 'behind', spacing: 20 },
        }),
        across([0.5, 0.1, 0.45, 0.9], 6, '#000000', {
          erase: true,
          brush: { hardness: 60, spacing: 10, opacity: 60 },
        }),
      ],
    },
  ],
  'paint sampled tip, hard edged': [
    'paint',
    {
      strokes: [
        across([0.1, 0.5, 0.9, 0.4], 12, '#204080', {
          brush: { tip: RING_TIP, spacing: 30, angle: 20, roundness: 70 },
        }),
        across([0.2, 0.2, 0.7, 0.9], 6, '#e02020', {
          brush: { aliased: true, spacing: 12 },
        }),
      ],
    },
  ],
  'paint textured, noisy, dual tip, wet edges': [
    'paint',
    {
      strokes: [
        across([0.1, 0.25, 0.9, 0.3], 10, '#305020', {
          brush: { texture: 'paper', textureDepth: 70, noise: true },
        }),
        across([0.1, 0.7, 0.9, 0.75], 10, '#803020', {
          brush: { dual: true, dualSize: 40, wetEdges: true },
        }),
      ],
    },
  ],
  'paint mixer brush': [
    'paint',
    {
      strokes: [
        ...UNDER,
        across([0.1, 0.4, 0.9, 0.35], 10, '#2040ff', {
          brush: { mixer: true, wet: 70, load: 40, mix: 60, spacing: 10 },
        }),
      ],
    },
  ],
  'paint auto mask': [
    'paint',
    {
      strokes: [
        across([0.1, 0.5, 0.9, 0.5], 16, '#ff00ff', { autoMask: 40 }),
        across([0.3, 0.2, 0.6, 0.8], 12, '#00ffff', {
          autoMask: 30,
          brush: { spacing: 10 },
        }),
      ],
    },
  ],
  'paint radial symmetry': [
    'paint',
    {
      symmetry: 'radial',
      segments: 5,
      strokes: [
        across([0.55, 0.45, 0.8, 0.3], 5, '#ffe000', {
          brush: { hardness: 50, spacing: 10, scatter: 20 },
        }),
      ],
    },
  ],
  'text warped arc': [
    'text',
    { warp: 'arc', warpBend: 40, position: 'center', size: 12 },
  ],
};

/** A layer's settings: `given` over its defaults. */
function propsOf(kind: string, given: Props): Props {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  return normalizeProps(layerSchema(spec), given) as Props;
}

/** What the bench gives a step and a GPU renderer, from `bench.ts`. */
export type DrawingBench = {
  /** The layer's 8-bit result on `bitmap`, as a canvas holds it (straight bytes). */
  eightBit(
    kind: string,
    bitmap: ImageBitmap,
    props: Props,
  ): Promise<Uint8ClampedArray>;
  /** The layer's GPU result on `input` (laid on as its step lays it), as floats. */
  gpu(kind: string, input: ImageBitmap, props: Props): Promise<Float32Array>;
};

/** The exact drawing with a 3D object's faces laid one by one, each whole: what their pages must not change. */
class FacesAlone extends ExactDrawing {
  override faces() {
    return false;
  }
}

/** The share of the pixels of two pictures that show more than 1/4096 apart. */
function shareApart(a: Float32Array, b: Float32Array): number {
  let over = 0;
  for (let i = 0; i < a.length; i += 4) {
    let most = Math.abs(a[i + 3] - b[i + 3]);
    for (let k = 0; k < 3; k++) {
      const shown = a[i + k] * a[i + 3] - b[i + k] * b[i + 3];
      most = Math.max(most, Math.abs(shown));
    }
    if (most > 1 / 4096) over++;
  }
  return over / (a.length / 4);
}

/**
 * Each drawing case (`DRAWING_CASES`), in levels of 255: `gpu …` the GPU
 * against the same drawing laid on exactly (the same coverage, floats on
 * the CPU), `8-bit …` the 8-bit engine against the GPU, as they show. And
 * the share of a 3D object's pixels that show apart from its faces laid
 * exactly one by one (`alone …`, 0–1).
 */
export async function parityDrawing(
  bench: DrawingBench,
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const bitmap = pictureOf(width, height);
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, bitmap);
  const source = await floatsOf(device, input);
  closePicture(device, input);
  const size = { width, height };
  for (const [name, entry] of Object.entries(DRAWING_CASES)) {
    const [kind, given, faces] = entry;
    pageFaces(faces ?? null);
    const props = propsOf(kind, given);
    const floats = await bench.gpu(kind, bitmap, props);
    const draw = DRAWINGS[kind];
    if (draw) {
      const drawing = await draw(
        size,
        props as never,
        { picture: assetPixels, art: (id) => benchArtOf(id, size) },
        async () => source,
      );
      const laid = async (sink: ExactDrawing) => {
        await drawing(sink, new CoverCanvas(width, height));
        return laidOver(props, source, sink.finish(), size);
      };
      const exact = await laid(new ExactDrawing(width, height));
      out[`gpu ${name}`] = shownApart(floats, exact);
      if (faces?.alone) {
        const alone = await laid(new FacesAlone(width, height));
        out[`alone ${name}`] = shareApart(floats, alone);
      }
    }
    const bytes = await bench.eightBit(kind, bitmap, props);
    out[`8-bit ${name}`] = layerApart(bytes, floats).max;
  }
  pageFaces(null);
  return out;
}
