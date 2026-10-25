import type { GpuRenderer } from '../render/gpu/renderer';
import type { PropSchema } from '../schema';
import type { LayerKind } from '.';
import { gpuAdjust } from './adjust/gpu';
import { gpuApplyImage } from './apply-image/gpu';
import { gpuBalance } from './balance/gpu';
import { gpuBitmap } from './bitmap/gpu';
import { gpuBlackWhite } from './black-white/gpu';
import { gpuBlur } from './blur/gpu';
import { gpuBody } from './body/gpu';
import { gpuBorder } from './border/gpu';
import { gpuCalibration } from './calibration/gpu';
import { gpuCanvas } from './canvas/gpu';
import { gpuCastShadow } from './cast-shadow/gpu';
import { gpuChannelMixer } from './channel-mixer/gpu';
import { gpuClone } from './clone/gpu';
import { gpuClouds } from './clouds/gpu';
import { gpuCollage } from './collage/gpu';
import { gpuColorBalance } from './color-balance/gpu';
import { gpuColorGrading } from './color-grading/gpu';
import { gpuColorize } from './colorize/gpu';
import { gpuContentAwareScale } from './content-aware-scale/gpu';
import { gpuConvertProfile } from './convert-profile/gpu';
import { gpuCrop } from './crop/gpu';
import { gpuCurve } from './curve/gpu';
import { gpuCutout } from './cutout/gpu';
import { gpuDecontaminate } from './decontaminate/gpu';
import { gpuDeinterlace } from './deinterlace/gpu';
import { gpuDenoise } from './denoise/gpu';
import { gpuDisplace } from './displace/gpu';
import { gpuDistort } from './distort/gpu';
import { gpuDodge } from './dodge/gpu';
import { gpuDuotone } from './duotone/gpu';
import { gpuEqualize } from './equalize/gpu';
import { gpuExposure } from './exposure/gpu';
import { gpuFace } from './face/gpu';
import { gpuFill } from './fill/gpu';
import { gpuFilter } from './filter/gpu';
import { gpuFraming } from './framing/gpu';
import { gpuGlitch } from './glitch/gpu';
import { gpuGradient } from './gradient/gpu';
import { gpuGradientMap } from './gradient-map/gpu';
import { gpuGrain } from './grain/gpu';
import { gpuHalftone } from './halftone/gpu';
import { gpuHarmonize } from './harmonize/gpu';
import { gpuHdrToning } from './hdr-toning/gpu';
import { gpuHeal } from './heal/gpu';
import { gpuHighPass } from './high-pass/gpu';
import { gpuHue } from './hue/gpu';
import { gpuImage } from './image/gpu';
import { gpuInpaint } from './inpaint/gpu';
import { gpuLensCorrection } from './lens-correction/gpu';
import { gpuLensFlare } from './lens-flare/gpu';
import { gpuLevels } from './levels/gpu';
import { gpuLightWrap } from './light-wrap/gpu';
import { gpuLighting } from './lighting/gpu';
import { gpuLiquify } from './liquify/gpu';
import { gpuLut } from './lut/gpu';
import { gpuMatch } from './match/gpu';
import { gpuMatchFocus } from './match-focus/gpu';
import { gpuMatchGrain } from './match-grain/gpu';
import { gpuMatting } from './matting/gpu';
import { gpuMedian } from './median/gpu';
import { gpuMirror } from './mirror/gpu';
import { gpuMixer } from './mixer/gpu';
import { gpuNoiseReduction } from './noise-reduction/gpu';
import { gpuNtsc } from './ntsc/gpu';
import { gpuOffset } from './offset/gpu';
import { gpuPaint } from './paint/gpu';
import { gpuPanorama } from './panorama/gpu';
import { gpuPatch } from './patch/gpu';
import { gpuPath } from './path/gpu';
import { gpuPattern } from './pattern/gpu';
import { gpuPerspectiveCrop } from './perspective-crop/gpu';
import { gpuPerspectiveWarp } from './perspective-warp/gpu';
import { gpuPhotoFilter } from './photo-filter/gpu';
import { gpuPixelate } from './pixelate/gpu';
import { gpuPointColor } from './point-color/gpu';
import { gpuPosterize } from './posterize/gpu';
import { gpuPresence } from './presence/gpu';
import { gpuPuppet } from './puppet/gpu';
import { gpuRaw } from './raw/gpu';
import { gpuRedEye } from './red-eye/gpu';
import { gpuResize } from './resize/gpu';
import { gpuSelectiveColor } from './selective-color/gpu';
import { gpuShape } from './shape/gpu';
import { gpuSharpen } from './sharpen/gpu';
import { gpuShear } from './shear/gpu';
import { gpuSketch } from './sketch/gpu';
import { gpuStack } from './stack/gpu';
import { gpuStylize } from './stylize/gpu';
import { gpuSvgFilter } from './svg-filter/gpu';
import { gpuText } from './text/gpu';
import { gpuThreshold } from './threshold/gpu';
import { gpuTone } from './tone/gpu';
import { gpuTransform } from './transform/gpu';
import { gpuTrim } from './trim/gpu';
import { gpuUpscale } from './upscale/gpu';
import { gpuVignette } from './vignette/gpu';
import { gpuWideAngle } from './wide-angle/gpu';

/*
 * Worker only. The layers the GPU engine computes so far. When every kind
 * is here the engine switches to them and `renderers.ts` goes
 * (docs/high-bit-pipeline.md).
 */
export const gpuRenderers: Partial<Record<LayerKind, GpuRenderer<PropSchema>>> =
  {
    adjust: gpuAdjust as GpuRenderer<PropSchema>,
    'apply-image': gpuApplyImage as GpuRenderer<PropSchema>,
    harmonize: gpuHarmonize as GpuRenderer<PropSchema>,
    match: gpuMatch as GpuRenderer<PropSchema>,
    'match-focus': gpuMatchFocus as GpuRenderer<PropSchema>,
    'match-grain': gpuMatchGrain as GpuRenderer<PropSchema>,
    balance: gpuBalance as GpuRenderer<PropSchema>,
    bitmap: gpuBitmap as GpuRenderer<PropSchema>,
    'black-white': gpuBlackWhite as GpuRenderer<PropSchema>,
    blur: gpuBlur as GpuRenderer<PropSchema>,
    body: gpuBody as GpuRenderer<PropSchema>,
    border: gpuBorder as GpuRenderer<PropSchema>,
    calibration: gpuCalibration as GpuRenderer<PropSchema>,
    canvas: gpuCanvas as GpuRenderer<PropSchema>,
    'cast-shadow': gpuCastShadow as GpuRenderer<PropSchema>,
    'channel-mixer': gpuChannelMixer as GpuRenderer<PropSchema>,
    clone: gpuClone as GpuRenderer<PropSchema>,
    collage: gpuCollage as GpuRenderer<PropSchema>,
    clouds: gpuClouds as GpuRenderer<PropSchema>,
    'color-balance': gpuColorBalance as GpuRenderer<PropSchema>,
    'color-grading': gpuColorGrading as GpuRenderer<PropSchema>,
    'content-aware-scale': gpuContentAwareScale as GpuRenderer<PropSchema>,
    crop: gpuCrop as GpuRenderer<PropSchema>,
    colorize: gpuColorize as GpuRenderer<PropSchema>,
    'convert-profile': gpuConvertProfile as GpuRenderer<PropSchema>,
    curve: gpuCurve as GpuRenderer<PropSchema>,
    cutout: gpuCutout as GpuRenderer<PropSchema>,
    decontaminate: gpuDecontaminate as GpuRenderer<PropSchema>,
    denoise: gpuDenoise as GpuRenderer<PropSchema>,
    displace: gpuDisplace as GpuRenderer<PropSchema>,
    distort: gpuDistort as GpuRenderer<PropSchema>,
    deinterlace: gpuDeinterlace as GpuRenderer<PropSchema>,
    dodge: gpuDodge as GpuRenderer<PropSchema>,
    duotone: gpuDuotone as GpuRenderer<PropSchema>,
    equalize: gpuEqualize as GpuRenderer<PropSchema>,
    exposure: gpuExposure as GpuRenderer<PropSchema>,
    face: gpuFace as GpuRenderer<PropSchema>,
    fill: gpuFill as GpuRenderer<PropSchema>,
    filter: gpuFilter as GpuRenderer<PropSchema>,
    framing: gpuFraming as GpuRenderer<PropSchema>,
    glitch: gpuGlitch as GpuRenderer<PropSchema>,
    gradient: gpuGradient as GpuRenderer<PropSchema>,
    'gradient-map': gpuGradientMap as GpuRenderer<PropSchema>,
    grain: gpuGrain as GpuRenderer<PropSchema>,
    halftone: gpuHalftone as GpuRenderer<PropSchema>,
    'hdr-toning': gpuHdrToning as GpuRenderer<PropSchema>,
    heal: gpuHeal as GpuRenderer<PropSchema>,
    'high-pass': gpuHighPass as GpuRenderer<PropSchema>,
    'lens-correction': gpuLensCorrection as GpuRenderer<PropSchema>,
    hue: gpuHue as GpuRenderer<PropSchema>,
    image: gpuImage as GpuRenderer<PropSchema>,
    inpaint: gpuInpaint as GpuRenderer<PropSchema>,
    'lens-flare': gpuLensFlare as GpuRenderer<PropSchema>,
    levels: gpuLevels as GpuRenderer<PropSchema>,
    liquify: gpuLiquify as GpuRenderer<PropSchema>,
    'light-wrap': gpuLightWrap as GpuRenderer<PropSchema>,
    lighting: gpuLighting as GpuRenderer<PropSchema>,
    lut: gpuLut as GpuRenderer<PropSchema>,
    matting: gpuMatting as GpuRenderer<PropSchema>,
    median: gpuMedian as GpuRenderer<PropSchema>,
    mirror: gpuMirror as GpuRenderer<PropSchema>,
    mixer: gpuMixer as GpuRenderer<PropSchema>,
    'noise-reduction': gpuNoiseReduction as GpuRenderer<PropSchema>,
    ntsc: gpuNtsc as GpuRenderer<PropSchema>,
    offset: gpuOffset as GpuRenderer<PropSchema>,
    panorama: gpuPanorama as GpuRenderer<PropSchema>,
    'perspective-crop': gpuPerspectiveCrop as GpuRenderer<PropSchema>,
    'perspective-warp': gpuPerspectiveWarp as GpuRenderer<PropSchema>,
    patch: gpuPatch as GpuRenderer<PropSchema>,
    paint: gpuPaint as GpuRenderer<PropSchema>,
    path: gpuPath as GpuRenderer<PropSchema>,
    pattern: gpuPattern as GpuRenderer<PropSchema>,
    'photo-filter': gpuPhotoFilter as GpuRenderer<PropSchema>,
    pixelate: gpuPixelate as GpuRenderer<PropSchema>,
    'point-color': gpuPointColor as GpuRenderer<PropSchema>,
    posterize: gpuPosterize as GpuRenderer<PropSchema>,
    presence: gpuPresence as GpuRenderer<PropSchema>,
    puppet: gpuPuppet as GpuRenderer<PropSchema>,
    raw: gpuRaw as GpuRenderer<PropSchema>,
    resize: gpuResize as GpuRenderer<PropSchema>,
    'red-eye': gpuRedEye as GpuRenderer<PropSchema>,
    'selective-color': gpuSelectiveColor as GpuRenderer<PropSchema>,
    shape: gpuShape as GpuRenderer<PropSchema>,
    sharpen: gpuSharpen as GpuRenderer<PropSchema>,
    shear: gpuShear as GpuRenderer<PropSchema>,
    sketch: gpuSketch as GpuRenderer<PropSchema>,
    stack: gpuStack as GpuRenderer<PropSchema>,
    stylize: gpuStylize as GpuRenderer<PropSchema>,
    'svg-filter': gpuSvgFilter as GpuRenderer<PropSchema>,
    text: gpuText as GpuRenderer<PropSchema>,
    threshold: gpuThreshold as GpuRenderer<PropSchema>,
    tone: gpuTone as GpuRenderer<PropSchema>,
    transform: gpuTransform as GpuRenderer<PropSchema>,
    trim: gpuTrim as GpuRenderer<PropSchema>,
    upscale: gpuUpscale as GpuRenderer<PropSchema>,
    vignette: gpuVignette as GpuRenderer<PropSchema>,
    'wide-angle': gpuWideAngle as GpuRenderer<PropSchema>,
  };
