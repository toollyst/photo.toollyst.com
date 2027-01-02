import type { LayerData, Size } from '../core/types';
import { normalizeProps } from '../schema';
import { adjust } from './adjust/spec';
import { animation } from './animation/spec';
import { applyImage } from './apply-image/spec';
import { artboards } from './artboards/spec';
import { assignProfile } from './assign-profile/spec';
import { audio } from './audio/spec';
import { balance } from './balance/spec';
import { bitmap } from './bitmap/spec';
import { blackWhite } from './black-white/spec';
import { blur } from './blur/spec';
import { board } from './board/spec';
import { body } from './body/spec';
import { border } from './border/spec';
import { brightnessContrast } from './brightness-contrast/spec';
import { calibration } from './calibration/spec';
import { canvas } from './canvas/spec';
import { castShadow } from './cast-shadow/spec';
import { channelMixer } from './channel-mixer/spec';
import { clone } from './clone/spec';
import { clouds } from './clouds/spec';
import { collage } from './collage/spec';
import { colorBalance } from './color-balance/spec';
import { colorGrading } from './color-grading/spec';
import { colorize } from './colorize/spec';
import { contentAwareScale } from './content-aware-scale/spec';
import { convertProfile } from './convert-profile/spec';
import { crop } from './crop/spec';
import { curve } from './curve/spec';
import { custom } from './custom/spec';
import { cutout } from './cutout/spec';
import { deblur } from './deblur/spec';
import { decontaminate } from './decontaminate/spec';
import { type LayerSpec, layerSchema } from './define';
import { deinterlace } from './deinterlace/spec';
import { denoise } from './denoise/spec';
import { dimension } from './dimension/spec';
import { displace } from './displace/spec';
import { distort } from './distort/spec';
import { dodge } from './dodge/spec';
import { duotone } from './duotone/spec';
import { encode } from './encode/spec';
import { equalize } from './equalize/spec';
import { exposure } from './exposure/spec';
import { face } from './face/spec';
import { fewColors } from './few-colors/spec';
import { fill } from './fill/spec';
import { filter } from './filter/spec';
import { flame } from './flame/spec';
import { framing } from './framing/spec';
import { gallery } from './gallery/spec';
import { glitch } from './glitch/spec';
import { gradient } from './gradient/spec';
import { gradientMap } from './gradient-map/spec';
import { gradientMesh } from './gradient-mesh/spec';
import { grain } from './grain/spec';
import { graph } from './graph/spec';
import { halftone } from './halftone/spec';
import { harmonize } from './harmonize/spec';
import { hdrToning } from './hdr-toning/spec';
import { heal } from './heal/spec';
import { highPass } from './high-pass/spec';
import { hue } from './hue/spec';
import { hueSaturation } from './hue-saturation/spec';
import { image } from './image/spec';
import { inpaint } from './inpaint/spec';
import { instance } from './instance/spec';
import { lensCorrection } from './lens-correction/spec';
import { lensFlare } from './lens-flare/spec';
import { levels } from './levels/spec';
import { lightWrap } from './light-wrap/spec';
import { lighting } from './lighting/spec';
import { liquify } from './liquify/spec';
import { livePaint } from './live-paint/spec';
import { lut } from './lut/spec';
import { match } from './match/spec';
import { matchFocus } from './match-focus/spec';
import { matchGrain } from './match-grain/spec';
import { matting } from './matting/spec';
import { median } from './median/spec';
import { mirror } from './mirror/spec';
import { mixer } from './mixer/spec';
import { noiseReduction } from './noise-reduction/spec';
import { ntsc } from './ntsc/spec';
import { offset } from './offset/spec';
import { paint } from './paint/spec';
import { panorama } from './panorama/spec';
import { patch } from './patch/spec';
import { path } from './path/spec';
import { pattern } from './pattern/spec';
import { pdf } from './pdf/spec';
import { perspectiveCrop } from './perspective-crop/spec';
import { perspectiveWarp } from './perspective-warp/spec';
import { photoFilter } from './photo-filter/spec';
import { pictureFrame } from './picture-frame/spec';
import { pixelate } from './pixelate/spec';
import { pointColor } from './point-color/spec';
import { posterize } from './posterize/spec';
import { presence } from './presence/spec';
import { puppet } from './puppet/spec';
import { raw } from './raw/spec';
import { redEye } from './red-eye/spec';
import { repeat } from './repeat/spec';
import { resize } from './resize/spec';
import { rub } from './rub/spec';
import { selectiveColor } from './selective-color/spec';
import { shape } from './shape/spec';
import { sharpen } from './sharpen/spec';
import { shear } from './shear/spec';
import { sketch } from './sketch/spec';
import { split } from './split/spec';
import { stack } from './stack/spec';
import { stylize } from './stylize/spec';
import { svgFilter } from './svg-filter/spec';
import { symbols } from './symbols/spec';
import { text } from './text/spec';
import { findLayerSpecsWith } from './text/wrap';
import { threshold } from './threshold/spec';
import { timeline } from './timeline/spec';
import { tone } from './tone/spec';
import { transform } from './transform/spec';
import { tree } from './tree/spec';
import { trim } from './trim/spec';
import { upscale } from './upscale/spec';
import { video } from './video/spec';
import { vignette } from './vignette/spec';
import { wideAngle } from './wide-angle/spec';

/**
 * Every layer kind the engine can render, in inspector order. To add one,
 * create `<kind>/spec.ts` and `<kind>/render.ts` and list it here and in
 * `renderers.ts`.
 */
export const layerSpecs = {
  crop,
  trim,
  'content-aware-scale': contentAwareScale,
  transform,
  resize,
  upscale,
  canvas,
  raw,
  border,
  framing,
  collage,
  board,
  adjust,
  tone,
  presence,
  levels,
  curve,
  lut,
  balance,
  match,
  hue,
  mixer,
  'color-grading': colorGrading,
  posterize,
  'few-colors': fewColors,
  deinterlace,
  ntsc,
  matting,
  equalize,
  exposure,
  'hdr-toning': hdrToning,
  puppet,
  'perspective-warp': perspectiveWarp,
  'wide-angle': wideAngle,
  'red-eye': redEye,
  threshold,
  'gradient-map': gradientMap,
  'gradient-mesh': gradientMesh,
  'live-paint': livePaint,
  'color-balance': colorBalance,
  'brightness-contrast': brightnessContrast,
  'hue-saturation': hueSaturation,
  'photo-filter': photoFilter,
  'channel-mixer': channelMixer,
  'apply-image': applyImage,
  calibration,
  'convert-profile': convertProfile,
  'assign-profile': assignProfile,
  displace,
  offset,
  shear,
  custom,
  'black-white': blackWhite,
  'selective-color': selectiveColor,
  filter,
  duotone,
  gradient,
  fill,
  blur,
  'lens-correction': lensCorrection,
  distort,
  stylize,
  'svg-filter': svgFilter,
  gallery,
  animation,
  timeline,
  audio,
  median,
  clouds,
  'lens-flare': lensFlare,
  decontaminate,
  'light-wrap': lightWrap,
  harmonize,
  'cast-shadow': castShadow,
  'match-grain': matchGrain,
  'match-focus': matchFocus,
  lighting,
  panorama,
  pattern,
  'perspective-crop': perspectiveCrop,
  stack,
  'high-pass': highPass,
  cutout,
  clone,
  heal,
  inpaint,
  patch,
  dodge,
  rub,
  deblur,
  denoise,
  colorize,
  body,
  sharpen,
  'noise-reduction': noiseReduction,
  'point-color': pointColor,
  pixelate,
  halftone,
  sketch,
  glitch,
  mirror,
  repeat,
  liquify,
  face,
  grain,
  vignette,
  image,
  instance,
  symbols,
  tree,
  'picture-frame': pictureFrame,
  flame,
  bitmap,
  video,
  path,
  shape,
  graph,
  dimension,
  paint,
  text,
  split,
  artboards,
  pdf,
  encode,
} as const;

export type LayerKind = keyof typeof layerSpecs;

const byKind: Record<string, LayerSpec> = layerSpecs;

export const getLayerSpec = (kind: string): LayerSpec | undefined =>
  Object.hasOwn(byKind, kind) ? byKind[kind] : undefined;

// Text wraps around layers of any kind.
findLayerSpecsWith(getLayerSpec);

/** Capabilities a spec declares as a flag (see `LayerSpec`). */
export type LayerFlag =
  | 'picture'
  | 'content'
  | 'retouch'
  | 'moves'
  | 'keepsScene';

/** The kinds whose spec declares `flag`, e.g. `KindWith<'retouch'>`. */
export type KindWith<F extends LayerFlag> = {
  [K in LayerKind]: (typeof layerSpecs)[K] extends { [P in F]: true }
    ? K
    : never;
}[LayerKind];

/** The kinds whose spec declares `flag`, in inspector order. */
export const kindsWith = <F extends LayerFlag>(flag: F): KindWith<F>[] =>
  Object.values(byKind)
    .filter((spec) => spec[flag] === true)
    .map((spec) => spec.kind as KindWith<F>);

/** Whether `kind`'s spec declares `flag`. */
export const layerIs = (kind: string, flag: LayerFlag) =>
  getLayerSpec(kind)?.[flag] === true;

/** Whether a layer, with its values, draws from what is under the board it is on (`LayerSpec.seesThrough`). */
export function readsUnder({
  kind,
  props,
}: Pick<LayerData, 'kind' | 'props'>): boolean {
  const through = getLayerSpec(kind)?.seesThrough;
  return typeof through === 'function' ? through(props) : !!through;
}

/**
 * The size a layer makes of an `input`-sized picture at full size, from
 * its values alone, before anything is drawn: the input's for every layer
 * but geometry (and for a kind there is none of: it draws nothing and
 * hands its input on), its spec's `size` for geometry, null when only
 * drawing tells (Trim, Center subject, Panorama).
 */
export function layerSize(
  layer: Pick<LayerData, 'kind' | 'props'>,
  input: Size,
): Size | null {
  const spec = getLayerSpec(layer.kind);
  if (spec?.role !== 'geometry') {
    return { width: input.width, height: input.height };
  }
  return (
    spec.size?.(input, normalizeProps(layerSchema(spec), layer.props)) ?? null
  );
}
