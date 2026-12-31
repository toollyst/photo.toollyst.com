import type { Stroke } from '../../../core/types';
import { cloneSourceMover } from '../../../retouch/clone-source';
import {
  clipBox,
  type LevelPixels,
  type PixelBox,
} from '../../../retouch/pixels';
import {
  isFlatPlane,
  type PixelPoint,
  type PlaneEdges,
  planeSources,
  sourcesBox,
  sourcesIn,
} from '../../../retouch/plane';
import type { SpotPlace, SpotSearch } from '../../../retouch/spot';
import { strokeBounds, strokeShift } from '../../../retouch/strokes';
import { holdingForStroke } from '../../spill-work';
import { moved, strokeCoverage } from '../../strokes/retouch';
import {
  pictureKey,
  settingsKey,
  strokeKeys,
} from '../../strokes/stroke-cache';
import { TEXTURE } from '../flags';
import { type PixelPass, runPixelPass } from '../pass';
import {
  boxesBytes,
  closePicture,
  copyInto,
  floatsOfParts,
  newPicture,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
  wholeOf,
} from '../picture';
import { remappedPicture } from '../remap';
import { gatheredFloats } from '../samples';
import { keepPicture, resumedPicture } from './kept-strokes';

/*
 * Worker only. How the retouching layers paint on the GPU (`render/
 * retouch.ts`'s `Retouch`, in floats): stroke by stroke onto a clear
 * picture the engine lays over the layer's input, each stroke reading
 * what shows as the strokes before it left it (what was painted, over the
 * picture, over what is under it when the layer samples all), and painting
 * its result through its brush (the canvas draws the brush's shape). What
 * a stroke copies is read on the GPU, shifted or along a plane (`remap.ts`,
 * as `readAt` reads); what is worked out on the CPU (healing's membrane,
 * a fill) reads and gives back unrounded levels. Clone, Heal and Patch
 * share it, as dodge paints the same way.
 */

const WGSL_OVER = /* wgsl */ `
fn over(top: vec4f, bottom: vec4f) -> vec4f {
  let a = top.a + bottom.a * (1.0 - top.a);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((top.rgb * top.a + bottom.rgb * bottom.a * (1.0 - top.a)) / a, a);
}
`;

const CLEAR: PixelPass = {
  name: 'retouch clear',
  values: [],
  code: 'fn pixel(color: vec4f) -> vec4f { return vec4f(0.0); }',
};

/**
 * What shows in a box (the pass's size) whose corner is at (`x`, `y`):
 * what was painted (`painted` 1) over the picture, over what is under it
 * (`all` 1); clear past the picture's edges.
 */
const SHOWN: PixelPass = {
  name: 'retouch shown',
  values: ['x', 'y', 'all', 'painted'],
  pictures: ['picture', 'under', 'done'],
  code: /* wgsl */ `
${WGSL_OVER}
fn pixel(color: vec4f) -> vec4f {
  let at = vec2i(here) + vec2i(i32(values.x), i32(values.y));
  let size = vec2i(textureDimensions(picture));
  if (any(at < vec2i(0)) || any(at >= size)) { return vec4f(0.0); }
  var shows = textureLoad(picture, vec2u(at), 0);
  if (values.all == 1.0) { shows = over(shows, textureLoad(under, vec2u(at), 0)); }
  if (values.painted == 0.0) { return shows; }
  return over(textureLoad(done, vec2u(at), 0), shows);
}
`,
};

/**
 * One stroke over its box (the pass's size; its input the brush there,
 * in its alpha): what was painted, taken back under the brush (`erase`)
 * or with `part` painted over it through the brush.
 */
const PAINT: PixelPass = {
  name: 'retouch paint',
  values: ['x', 'y', 'erase'],
  pictures: ['done', 'part'],
  code: /* wgsl */ `
${WGSL_OVER}
fn pixel(brush: vec4f) -> vec4f {
  let at = here + vec2u(u32(values.x), u32(values.y));
  let before = textureLoad(done, at, 0);
  if (values.erase == 1.0) { return vec4f(before.rgb, before.a * (1.0 - brush.a)); }
  let p = textureLoad(part, here, 0);
  return over(vec4f(p.rgb, p.a * brush.a), before);
}
`,
};

/** Floats off the GPU (0–1) made levels (0–255) where they are: rounded to a float once, as they always were. */
function asLevels(floats: Float32Array): Float32Array {
  for (let i = 0; i < floats.length; i++) floats[i] *= 255;
  return floats;
}

/** An alpha (0–255, a value a pixel) as a brush picture: clear but for its alpha. */
export function brushOfAlpha(
  device: GPUDevice,
  alpha: Uint8Array | Float32Array,
  width: number,
  height: number,
): Picture {
  const floats = new Float32Array(width * height * 4);
  for (let i = 0; i < alpha.length; i++) floats[i * 4 + 3] = alpha[i] / 255;
  return pictureOfFloats(device, width, height, floats);
}

const BRUSH_OF_BITS = /* wgsl */ `
@group(0) @binding(0) var bits: texture_2d<u32>;
@group(0) @binding(1) var brush: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(bits);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let inside = textureLoad(bits, id.xy, 0).r != 0u;
  textureStore(brush, id.xy, vec4f(0.0, 0.0, 0.0, select(0.0, 1.0, inside)));
}
`;

const brushPipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

/** Bits (a byte a pixel, nonzero inside) on the GPU, the caller's to destroy. */
export function bitsTexture(
  device: GPUDevice,
  values: Uint8Array,
  width: number,
  height: number,
): GPUTexture {
  const bits = device.createTexture({
    label: 'brush bits',
    size: [width, height],
    format: 'r8uint',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
  });
  device.queue.writeTexture(
    { texture: bits },
    values,
    { bytesPerRow: width, rowsPerImage: height },
    [width, height],
  );
  return bits;
}

/**
 * Bits (a byte a pixel, nonzero inside) as a brush picture, made on the
 * GPU: `brushOfAlpha` of 255 inside and 0 out. The bits' texture comes
 * back too, for more GPU work: the caller's to destroy.
 */
export function brushOfBits(
  device: GPUDevice,
  values: Uint8Array,
  width: number,
  height: number,
): { brush: Picture; bits: GPUTexture } {
  const bits = bitsTexture(device, values, width, height);
  let pipeline = brushPipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'brush of bits',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          label: 'brush of bits',
          code: BRUSH_OF_BITS,
        }),
        entryPoint: 'main',
      },
    });
    brushPipelines.set(device, pipeline);
  }
  const brush = newPicture(device, width, height);
  const encoder = device.createCommandEncoder({ label: 'brush of bits' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: bits.createView() },
        { binding: 1, resource: brush.texture.createView() },
      ],
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
  pass.end();
  device.queue.submit([encoder.finish()]);
  return { brush, bits };
}

/**
 * A retouching layer (`kind`, its spec's `schema`) painting `strokes` over
 * `input` on the GPU, as `render/strokes/retouch.ts`'s `retouching` on the 8-bit
 * engine: with the longest run of them already painted (`kept-strokes.ts`;
 * every stroke reads the picture, so the picture counts), the strokes left
 * to paint, and `keep` to keep what it holds once they are.
 */
export function gpuRetouching(
  kind: string,
  schema: Record<string, unknown>,
  props: Record<string, unknown> & { strokes: Stroke[]; sample: string },
  device: GPUDevice,
  input: Picture,
  under: Picture | null,
) {
  const all = props.sample === 'all' && Boolean(under);
  const keys = strokeKeys(
    `gpu ${kind} ${input.width}x${input.height} ${settingsKey(schema, props, 'strokes')} ${pictureKey(input)} ${all ? pictureKey(under) : ''}`,
    props.strokes,
  );
  const start = resumedPicture(device, keys);
  const retouch = new GpuRetouch(
    device,
    input,
    props.sample,
    under,
    start?.picture,
  );
  return {
    retouch,
    strokes: props.strokes.slice(start?.done ?? 0),
    keep: () => keepPicture(device, keys, start?.done ?? null, retouch.painted),
  };
}

/** The canvas retouching paints on, on the GPU, and the picture it reads. */
export class GpuRetouch {
  /** What was painted so far: the layer's picture. */
  readonly painted: Picture;
  readonly width: number;
  readonly height: number;
  private readonly all: boolean;

  /** With `from`, it paints on that picture (the strokes so far on it, its own to keep). */
  constructor(
    private readonly device: GPUDevice,
    private readonly picture: Picture,
    sample: string,
    private readonly under: Picture | null,
    from?: Picture,
  ) {
    this.painted = from ?? runPixelPass(device, CLEAR, picture, {});
    this.width = picture.width;
    this.height = picture.height;
    this.all = sample === 'all' && Boolean(under);
  }

  /** The pixels a stroke can touch, `margin` more each way, inside the picture. */
  boxOf(stroke: Stroke, margin = 0): PixelBox | null {
    return clipBox(
      strokeBounds(stroke, this.width, this.height, margin),
      this.width,
      this.height,
    );
  }

  /**
   * What shows in `box` (anywhere: clear past the picture's edges), as
   * retouched so far, or as the picture was (`painted` false). A new
   * picture the box's size.
   */
  shown(box: PixelBox, painted = true): Picture {
    return runPixelPass(
      this.device,
      SHOWN,
      this.picture,
      { x: box.x, y: box.y, all: this.all ? 1 : 0, painted: painted ? 1 : 0 },
      {
        pictures: {
          picture: this.picture,
          under: this.under ?? this.picture,
          done: this.painted,
        },
        width: box.width,
        height: box.height,
      },
    );
  }

  /** `shown` in each of `boxes` as levels (0–255, unrounded), for the CPU: all read off the GPU at once. */
  read(boxes: readonly PixelBox[]): Promise<LevelPixels[]> {
    // On the GPU, in the buffer read, and as levels.
    return holdingForStroke(3 * boxesBytes(boxes), async () => {
      const shown: Picture[] = [];
      try {
        for (const box of boxes) shown.push(this.shown(box));
        const floats = await floatsOfParts(
          this.device,
          shown.map((picture) => ({ picture, box: wholeOf(picture) })),
        );
        return boxes.map(({ width, height }, i) => ({
          width,
          height,
          data: asLevels(floats[i]),
        }));
      } finally {
        for (const picture of shown) closePicture(this.device, picture);
      }
    });
  }

  /**
   * Where a spot (`search`, over `box`) copies from, only the pixels it
   * compares read off the GPU: gathered from what shows, never worked out
   * again there, which another shader could round otherwise.
   */
  spotted(box: PixelBox, search: SpotSearch): Promise<SpotPlace | null> {
    const held = boxesBytes([box]) + 3 * search.mostRead * 16;
    return holdingForStroke(held, async () => {
      const shown = this.shown(box);
      try {
        return await search.bySamples(async (places, count) =>
          asLevels(
            await gatheredFloats(
              this.device,
              shown,
              search.samples,
              places,
              count,
            ),
          ),
        );
      } finally {
        closePicture(this.device, shown);
      }
    });
  }

  /**
   * What shows brought to `box` by `mover` (pixel centers to where they
   * come from), read between pixels as `readAt` reads; clear where
   * nothing comes. A new picture the box's size.
   */
  along(box: PixelBox, sources: Float64Array, painted = true): Picture | null {
    const from = sourcesBox(sources, this.width, this.height);
    if (!from) return null;
    const shown = this.shown(from, painted);
    const map = new Float32Array(sources.length);
    for (let i = 0; i < sources.length; i += 2) {
      map[i] = sources[i] - from.x - 0.5;
      map[i + 1] = sources[i + 1] - from.y - 0.5;
    }
    const out = remappedPicture(this.device, shown, map, 'clear', box);
    closePicture(this.device, shown);
    return out;
  }

  /** `along` for a `mover`. */
  moved(
    box: PixelBox,
    mover: (point: PixelPoint) => PixelPoint,
    painted = true,
  ): Picture | null {
    return this.along(box, sourcesIn(box, mover), painted);
  }

  /**
   * What a copying stroke brings to `box` (`Retouch.copied`): what shows
   * shifted by its source's offset, or on a plane (Vanishing Point) or
   * through the Clone Source transform read along it. Null for a stroke
   * without a source. A new picture the box's size.
   */
  copied(stroke: Stroke, box: PixelBox, plane: PlaneEdges): Picture | null {
    const flat = isFlatPlane(plane);
    const turned = flat
      ? cloneSourceMover(stroke, this.width, this.height)
      : null;
    if (flat && !turned) {
      const shift = strokeShift(stroke, this.width, this.height);
      return shift ? this.shown(moved(box, shift)) : null;
    }
    const sources = turned
      ? sourcesIn(box, turned)
      : planeSources(stroke, plane, box, this.width, this.height);
    return sources ? this.along(box, sources) : null;
  }

  /** The stroke's brush in `box`: the canvas the 8-bit engine paints through, and it on the GPU. */
  coverage(stroke: Stroke, box: PixelBox) {
    const canvas = strokeCoverage(stroke, box, this.width, this.height);
    return { canvas, picture: pictureOfBitmap(this.device, canvas) };
  }

  /** Paints `part` (the box's size) through `brush` (its alpha), or takes back under it. */
  paint(box: PixelBox, part: Picture | null, brush: Picture) {
    const done = runPixelPass(
      this.device,
      PAINT,
      brush,
      { x: box.x, y: box.y, erase: part ? 0 : 1 },
      { pictures: { done: this.painted, part: part ?? brush } },
    );
    copyInto(this.device, done, this.painted, box.x, box.y);
    closePicture(this.device, done);
  }

  /** Takes back what was painted under the brush. */
  erase(box: PixelBox, brush: Picture) {
    this.paint(box, null, brush);
  }
}
