import { type RepeatSettings, repeatMaps } from '../../core/path/repeat';
import { applyAffine } from '../../core/place/affine';
import { placementBox } from '../../core/place/geometry';
import {
  nineSliceCells,
  nineSliceCuts,
  slicedSource,
} from '../../core/place/nine-slice';
import {
  isDistorted,
  isWholeFrame,
  pictureMap,
  warpCells,
} from '../../core/place/placement';
import type { Placement, Rect, Size } from '../../core/types';
import { gpuDevice } from '../gpu/device';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import { drawnBox } from '../screen/drawn';
import { NO_SETTINGS } from '../state';
import { over } from '../style-exact';
import type { CompositeLayers } from './bench-composite';
import { laidOver, placedExactly } from './bench-drawing';
import type { Floats } from './bench-exact-geometry';
import {
  BENCH_LAYER,
  benchArtOf,
  benchLayerOf,
  bytesOf,
  pictureOf,
  shownApart,
} from './bench-pictures';

/*
 * Worker only. The layers that draw a picture again in the benches
 * (docs/high-bit-pipeline.md P7 WP7): an instance (another layer of the
 * photo, `BENCH_LAYER`, placed in its box, 9-sliced or not) and Repeat
 * (what is on its layer, copied through each map). Both read their copies
 * bicubically on the GPU where the 8-bit engine lets the canvas smooth
 * them, so they are held to the same copies worked out exactly in floats
 * (`exactCopies`, for `bench.ts`'s `exactLayers`), as they show.
 */

type Props = Record<string, unknown>;

/** The bench's other layer as the GPU context gives it (`GpuContext.layer`), and as a brush draws it (`art`, cut as the pipeline's `brushArt` cuts it). */
export function benchLayerSources(
  device: GPUDevice,
  size: Size,
): Pick<GpuContext, 'layer' | 'art'> {
  return {
    layer: async (id) => {
      if (id !== BENCH_LAYER) return null;
      const drawn = benchLayerOf(size.width, size.height);
      const picture = pictureOfBitmap(device, drawn);
      drawn.close();
      return picture;
    },
    art: (id) => benchArtOf(id, size),
  };
}

/** Settings these layers are benched with: the other layer to draw again, copies of it. */
export const COPIES_GIVEN: Record<string, Props> = {
  instance: {
    of: BENCH_LAYER,
    placement: { x: 0.1, y: 0.15, width: 0.6, height: 0.55, rotation: 12 },
  },
  symbols: {
    brushArt: BENCH_LAYER,
    instances: [
      { x: 0.25, y: 0.3, size: 40, rotation: 0, opacity: 100 },
      { x: 0.7, y: 0.6, size: 30, rotation: 25, opacity: 70 },
      {
        x: 0.5,
        y: 0.75,
        size: 20,
        rotation: -40,
        opacity: 100,
        tint: '#20c060',
        tintAmount: 60,
      },
    ],
  },
};

/**
 * The bench's other layer as straight floats, `width` × `height`, as the
 * GPU holds it (`benchLayerSources`'s upload): the canvas keeps it
 * premultiplied, so where it is see-through its straight color is the
 * bytes divided unrounded, not the bytes `getImageData` rounds them to
 * (up to half a level apart, at its alpha of 0.85).
 */
async function layerFloats(
  device: GPUDevice,
  width: number,
  height: number,
): Promise<Floats> {
  const drawn = benchLayerOf(width, height);
  const picture = pictureOfBitmap(device, drawn);
  drawn.close();
  try {
    return { data: await floatsOf(device, picture), width, height };
  } finally {
    closePicture(device, picture);
  }
}

/** A picture's pixel past its edge reading its edge, premultiplied. */
function premultipliedAt(picture: Floats, x: number, y: number) {
  const cx = Math.min(picture.width - 1, Math.max(0, x));
  const cy = Math.min(picture.height - 1, Math.max(0, y));
  const i = (cy * picture.width + cx) * 4;
  const a = picture.data[i + 3];
  return [
    picture.data[i] * a,
    picture.data[i + 1] * a,
    picture.data[i + 2] * a,
    a,
  ];
}

/**
 * What the original drew at `size`, its 9-slice `guides` keeping the
 * corners' size, as the GPU draws it (`instance/gpu.ts`'s `slicedPicture`):
 * each pixel from its cell, between pixels on premultiplied color.
 */
function slicedExactly(drawn: Floats, guides: Rect, size: Size): Floats | null {
  const part = drawnBox(drawn.data, drawn.width, drawn.height) ?? {
    x: 0,
    y: 0,
    width: drawn.width,
    height: drawn.height,
  };
  const width = Math.max(1, Math.round(Math.abs(size.width)));
  const height = Math.max(1, Math.round(Math.abs(size.height)));
  const scale = { x: width / drawn.width, y: height / drawn.height };
  if (!nineSliceCells(part, guides, scale).length) return null;
  const { across, down } = nineSliceCuts(part, guides, scale);
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = slicedSource(down, y + 0.5);
    if (v === null) continue;
    for (let x = 0; x < width; x++) {
      const u = slicedSource(across, x + 0.5);
      if (u === null) continue;
      const px = u - 0.5;
      const py = v - 0.5;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const kx = px - ix;
      const ky = py - iy;
      const a = premultipliedAt(drawn, ix, iy);
      const b = premultipliedAt(drawn, ix + 1, iy);
      const c = premultipliedAt(drawn, ix, iy + 1);
      const d = premultipliedAt(drawn, ix + 1, iy + 1);
      const sum = a.map((_, k) => {
        const top = a[k] + (b[k] - a[k]) * kx;
        const bottom = c[k] + (d[k] - c[k]) * kx;
        return top + (bottom - top) * ky;
      });
      const at = (y * width + x) * 4;
      if (sum[3] <= 0) continue;
      data[at] = sum[0] / sum[3];
      data[at + 1] = sum[1] / sum[3];
      data[at + 2] = sum[2] / sum[3];
      data[at + 3] = sum[3];
    }
  }
  return { data, width, height };
}

/** An instance worked out exactly: the other layer placed (9-sliced first when asked), laid over the picture. */
async function instanceExact(
  device: GPUDevice,
  props: Props,
  source: Float32Array,
  size: Size,
) {
  const drawn = await layerFloats(device, size.width, size.height);
  const placement = props.placement as Placement;
  if (isWholeFrame(placement)) return laidOver(props, source, drawn.data, size);
  const picture = props.nineSlice
    ? slicedExactly(drawn, props.slices as Rect, placementBox(placement, size))
    : drawn;
  const top = picture
    ? placedExactly(
        picture,
        pictureMap(placement, size),
        size,
        isDistorted(placement)
          ? placement.warp
            ? warpCells(placement.warp)
            : 4
          : null,
      )
    : new Float32Array(size.width * size.height * 4);
  return laidOver(props, source, top, size);
}

/** Repeat worked out exactly: the box of what is drawn, copied through each map in floats, each over those before. */
async function repeatExact(
  _device: GPUDevice,
  props: Props,
  source: Float32Array,
  size: Size,
) {
  const { width, height } = size;
  const box = drawnBox(source, width, height);
  if (!box) return source;
  const part = new Float32Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const from = ((box.y + y) * width + box.x) * 4;
    part.set(source.subarray(from, from + box.width * 4), y * box.width * 4);
  }
  const piece = { data: part, width: box.width, height: box.height };
  let out: { data: Float32Array; width: number; height: number } = {
    data: new Float32Array(width * height * 4),
    width,
    height,
  };
  for (const map of repeatMaps(props as RepeatSettings, size, box)) {
    const copy = placedExactly(
      piece,
      (s, t) => applyAffine(map, box.x + s * box.width, box.y + t * box.height),
      size,
      null,
    );
    out = over(out, { data: copy, width, height }, 100, 'source-over');
  }
  return out.data;
}

/** The bench's photo with only a part kept (the rest clear): something drawn on a layer, with room round it to repeat into. */
function onLayer(source: Float32Array, width: number, height: number) {
  const out = Float32Array.from(source);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside =
        x >= width * 0.3 &&
        x < width * 0.55 &&
        y >= height * 0.3 &&
        y < height * 0.6;
      if (!inside) out.fill(0, (y * width + x) * 4, (y * width + x + 1) * 4);
    }
  }
  return out;
}

const MOVED = { x: 0.1, y: 0.15, width: 0.6, height: 0.55, rotation: 12 };

/** The cases each is held to, the picture each starts from, and its exact result. */
const COPIES: Record<
  string,
  {
    cases: Props[];
    input?: (
      source: Float32Array,
      width: number,
      height: number,
    ) => Float32Array;
    exact: (
      device: GPUDevice,
      props: Props,
      source: Float32Array,
      size: Size,
    ) => Promise<Float32Array>;
  }
> = {
  instance: {
    cases: [
      { of: BENCH_LAYER, placement: MOVED },
      {
        of: BENCH_LAYER,
        placement: {
          ...MOVED,
          x: -0.1,
          width: 0.9,
          height: 0.7,
          rotation: 0,
          flipX: true,
          skewY: 8,
        },
      },
      {
        of: BENCH_LAYER,
        placement: { ...MOVED, corners: [0.1, 0, 0.9, 0.15, 1, 1, 0, 0.85] },
      },
      {
        of: BENCH_LAYER,
        nineSlice: true,
        slices: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
        placement: { x: 0.05, y: 0.1, width: 0.9, height: 0.4, rotation: 0 },
      },
      {
        of: BENCH_LAYER,
        nineSlice: true,
        placement: { x: 0.3, y: 0.3, width: 0.25, height: 0.6, rotation: 20 },
      },
    ],
    exact: instanceExact,
  },
  repeat: {
    cases: [
      { mode: 'radial', count: 5, turn: true, x: 60, y: 45 },
      { mode: 'radial', count: 3, turn: false, x: 40, y: 50 },
      { mode: 'grid', columns: 3, rows: 2, gapX: 1.5, gapY: -10 },
      { mode: 'mirror', axis: 30, x: 50, y: 50 },
    ],
    input: onLayer,
    exact: repeatExact,
  },
};

/**
 * Each case's GPU result (laid over its input as a step lays it) against
 * the same copies worked out exactly in floats, as they show (copies laid
 * on clear leave colors where little shows), at full size (`kind n`) and
 * as a preview (`kind n at half`: half the size at scale 0.5), in levels
 * of 255.
 */
export async function exactCopies(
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
    const size = { width: w, height: h };
    const photo = Float32Array.from(bytesOf(pictureOf(w, h)), (v) => v / 255);
    const context: GpuContext = {
      ...NO_SETTINGS,
      device,
      scale,
      status: () => {},
      photo: () => null,
      under: null,
      ...benchLayerSources(device, size),
    };
    for (const [kind, { cases, input, exact }] of Object.entries(COPIES)) {
      const source = input ? input(photo, w, h) : photo;
      const start: Picture = pictureOfFloats(device, w, h, source);
      try {
        for (const [n, given] of cases.entries()) {
          const layer = layers.layer(kind, given);
          if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
          const output = await layer(start, context);
          const floats = await floatsOf(device, output);
          if (output !== start) closePicture(device, output);
          const expected = await exact(
            device,
            layers.props(kind, given),
            source,
            size,
          );
          out[`${kind} ${n}${at}`] =
            floats.length === expected.length
              ? shownApart(floats, expected)
              : Number.NaN;
        }
      } finally {
        closePicture(device, start);
      }
    }
  }
  return out;
}
