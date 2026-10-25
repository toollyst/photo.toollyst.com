import type { Size } from '../core/types';
import { readKernel } from '../filters/displace';
import { gaussianReach } from '../render/gpu/blur';
import type { PropSchema, PropsOf } from '../schema';
import type { LayerKind, layerSpecs } from '.';
import type { blur } from './blur/spec';
import type { GpuKind } from './gpu-renderers';
import type { sharpen } from './sharpen/spec';

/*
 * How far each GPU renderer reads its input round a pixel of its result,
 * the seam the tiles stand on (docs/high-bit-pipeline.md, P7; G11 cuts a
 * large picture in tiles and gives each this much more round it). Every
 * kind the GPU computes has one, the type keeping the list whole. A kind
 * is given a number only where its renderer was read and proven to read
 * no further; any other says the whole picture, never less than it reads.
 * The opacity, blend mode and region the pipeline adds read the pixel
 * alone; layer styles are the pipeline's, not a renderer's.
 */

/**
 * How far a layer's result at a pixel reads its input: 0 that pixel
 * alone; a number, the pixels that far round it (a square, in pixels of
 * the picture the layer runs on); 'whole' the whole picture: it moves
 * pixels anywhere or changes the picture's size, reads numbers of all of
 * it (auto, a histogram, a match), shows it to a model, or reads further
 * than worked out here. Where a pixel is (a gradient's, a vignette's) is
 * not reading: a tile knows its place.
 */
export type Reach = number | 'whole';

/** A kind's reach from its settings, the picture's scale (`GpuContext.scale`) and the size it runs at. */
type ReachOf<S extends PropSchema> = (
  props: PropsOf<S>,
  scale: number,
  size: Size,
) => Reach;

const point = (): Reach => 0;
const whole = (): Reach => 'whole';

/** Blur's methods: a share of the short side, as the renderer reads it. */
function blurReach(props: PropsOf<typeof blur.props>, size: Size): Reach {
  const short = Math.min(size.width, size.height);
  const radius = (short * props.radius) / 100;
  switch (props.method) {
    case 'gaussian':
      return gaussianReach(radius);
    case 'box':
    case 'smart':
      return Math.max(1, Math.round(radius));
    case 'surface':
      // A guided filter: the mean of means of a box that wide.
      return 2 * Math.max(1, Math.round(radius));
    case 'motion':
      return Math.ceil((short * props.distance) / 100);
    default:
      return 'whole';
  }
}

/** Smart Sharpen's soft copy and masks (none of a blur it removes). */
function sharpenReach(
  props: PropsOf<typeof sharpen.props>,
  scale: number,
): Reach {
  if (props.amount === 0) return 0;
  if (props.remove === 'lens' || props.remove === 'motion') return 'whole';
  const reach = props.radius * scale;
  const soft = gaussianReach(reach);
  let most = soft;
  // The features' slope reads a pixel round; their masks blur it.
  if (props.masking > 0) {
    most = Math.max(most, 1 + gaussianReach(Math.max(1, reach)));
  }
  if (props.shadowFade > 0 || props.highlightFade > 0) {
    most = Math.max(most, 1 + gaussianReach(Math.max(1, reach * 2)));
  }
  if (props.noise > 0) {
    most = Math.max(most, soft + gaussianReach(Math.max(0.6, reach * 0.5)));
  }
  return most;
}

const reachByKind: {
  [K in GpuKind]: ReachOf<(typeof layerSpecs)[K]['props']>;
} = {
  // Each pixel's color alone.
  adjust: point,
  'black-white': point,
  calibration: point,
  'channel-mixer': point,
  'color-balance': point,
  'color-grading': point,
  'convert-profile': point,
  curve: point,
  duotone: point,
  exposure: point,
  filter: point,
  'gradient-map': point,
  hue: point,
  lut: point,
  mixer: point,
  ntsc: point,
  'photo-filter': point,
  'point-color': point,
  posterize: point,
  'selective-color': point,
  threshold: point,
  levels: (props) => (props.auto ? 'whole' : 0),
  // Laid over each pixel where it is.
  fill: point,
  gradient: point,
  grain: point,
  'lens-flare': point,
  vignette: point,
  // Output settings: the picture passes through.
  animation: point,
  artboards: point,
  audio: point,
  encode: point,
  pdf: point,
  split: point,
  timeline: point,
  // A neighborhood, read from the renderer.
  blur: (props, _scale, size) => blurReach(props, size),
  custom: (props) => {
    const kernel = readKernel(props.kernel);
    return kernel
      ? Math.ceil((Math.round(Math.sqrt(kernel.length)) - 1) / 2)
      : 0;
  },
  deinterlace: () => 1,
  'high-pass': (props, scale) =>
    gaussianReach(Math.max(0.3, props.radius * scale)),
  median: (props, scale) =>
    props.method === 'despeckle'
      ? 1
      : Math.max(1, Math.round(Math.max(1, props.radius * scale))),
  sharpen: sharpenReach,
  tone: (props, _scale, size) =>
    props.shadows || props.highlights
      ? gaussianReach((props.radius / 100) * Math.max(size.width, size.height))
      : 0,
  // The whole picture: geometry and warps, numbers of all of it, models,
  // drawings and effects not worked out here.
  'apply-image': whole,
  balance: whole,
  bitmap: whole,
  body: whole,
  border: whole,
  canvas: whole,
  'cast-shadow': whole,
  clone: whole,
  clouds: whole,
  collage: whole,
  colorize: whole,
  'content-aware-scale': whole,
  crop: whole,
  cutout: whole,
  decontaminate: whole,
  denoise: whole,
  dimension: whole,
  displace: whole,
  distort: whole,
  dodge: whole,
  equalize: whole,
  face: whole,
  framing: whole,
  gallery: whole,
  glitch: whole,
  'gradient-mesh': whole,
  graph: whole,
  halftone: whole,
  harmonize: whole,
  'hdr-toning': whole,
  heal: whole,
  image: whole,
  inpaint: whole,
  instance: whole,
  'lens-correction': whole,
  'light-wrap': whole,
  lighting: whole,
  liquify: whole,
  'live-paint': whole,
  match: whole,
  'match-focus': whole,
  'match-grain': whole,
  matting: whole,
  mirror: whole,
  'noise-reduction': whole,
  offset: whole,
  paint: whole,
  panorama: whole,
  patch: whole,
  path: whole,
  pattern: whole,
  'perspective-crop': whole,
  'perspective-warp': whole,
  pixelate: whole,
  presence: whole,
  puppet: whole,
  raw: whole,
  'red-eye': whole,
  repeat: whole,
  resize: whole,
  shape: whole,
  shear: whole,
  sketch: whole,
  stack: whole,
  stylize: whole,
  'svg-filter': whole,
  symbols: whole,
  text: whole,
  transform: whole,
  trim: whole,
  upscale: whole,
  video: whole,
  'wide-angle': whole,
};

/**
 * How far a layer of `kind` with `props` reads round each pixel of its
 * result (`Reach`), at `scale` on a picture of `size`; 'whole' for a
 * kind the GPU has no renderer of (a board: the pipeline's own).
 */
export function gpuReach(
  kind: LayerKind,
  props: Record<string, unknown>,
  scale: number,
  size: Size,
): Reach {
  const of = (
    reachByKind as unknown as Partial<
      Record<LayerKind, ReachOf<PropSchema> | undefined>
    >
  )[kind];
  return of ? of(props as PropsOf<PropSchema>, scale, size) : 'whole';
}
