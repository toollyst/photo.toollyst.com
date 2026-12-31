import type { Iris } from '../../filters/aperture';
import {
  fieldIsSlow,
  fieldMask,
  irisMask,
  mixByMask,
  tiltShiftMask,
} from '../../filters/blur-gallery';
import {
  averageBlur,
  boxBlurPlanes,
  lensBlur,
  motionBlur,
  smartBlur,
  spinBlur,
  surfaceBlur,
  zoomBlur,
} from '../../filters/blurs';
import {
  depthAmount,
  layPainted,
  sharpKeptLevels,
} from '../../filters/depth-blur';
import { pathBlur } from '../../filters/path-blur';
import { fromPlanes, type Planes, toPlanes } from '../../filters/planes';
import { blurCanvas } from '../../render/blur';
import { taken } from '../../render/breath';
import { createCanvas, withPixels } from '../../render/canvas';
import { paintStrokes } from '../../render/mask/mask-shapes';
import { withinRegion } from '../../render/mask/region';
import { fineDepth, onSceneDepth } from '../../render/models/scene-depth';
import type { LayerRenderer, RenderContext } from '../define';
import type { blur } from './spec';

type Props = Parameters<LayerRenderer<typeof blur.props>>[1];

/** The lens blur's iris, as the layer's values say it. */
const irisOf = (props: Props): Iris => ({
  blades: Number(props.blades),
  curvature: props.curvature,
  rotation: props.rotation,
  bokeh: props.bokeh,
});

/** Every blur but the Gaussian, on floats; sizes from shares of the short side. */
function blurPlanes(planes: Planes, props: Props): Planes {
  const short = Math.min(planes.width, planes.height);
  const radius = (short * props.radius) / 100;
  const cx = (planes.width * props.centerX) / 100;
  const cy = (planes.height * props.centerY) / 100;
  switch (props.method) {
    case 'box':
      return boxBlurPlanes(planes, radius);
    case 'motion':
      return motionBlur(planes, props.angle, (short * props.distance) / 100);
    case 'spin':
      return spinBlur(planes, cx, cy, props.spin);
    case 'zoom':
      return zoomBlur(planes, cx, cy, 1 + props.zoom / 100);
    case 'path':
      return pathBlur(
        planes,
        props.path,
        (short * props.distance) / 100,
        props.centered,
      );
    case 'surface':
      return surfaceBlur(planes, radius, props.edges);
    case 'smart':
      return smartBlur(
        planes,
        radius,
        props.smartThreshold,
        props.smartQuality,
        props.smartMode,
      );
    case 'average':
      return averageBlur(planes);
    case 'lens':
      return lensBlur(
        planes,
        radius,
        props.highlights,
        props.highlightLevel,
        irisOf(props),
      );
    default:
      return planes;
  }
}

type Source = ImageBitmap | OffscreenCanvas;

function readPixels(source: Source): Uint8ClampedArray {
  const [, context] = createCanvas(source.width, source.height);
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, source.width, source.height).data;
}

/** Copies blurred to a quarter, half, three quarters and all of the strength. */
const GALLERY_LEVELS = 4;

/** Tilt-shift, iris and field: sharp in places, blurred more in others. */
function blurGallery(input: Source, props: Props) {
  const { width, height } = input;
  const short = Math.min(width, height);
  const radius = (short * props.radius) / 100;
  const levels = [readPixels(input)];
  for (let k = 1; k <= GALLERY_LEVELS; k++) {
    levels.push(readPixels(blurCanvas(input, (radius * k) / GALLERY_LEVELS)));
  }
  const zone = {
    cx: (width * props.centerX) / 100,
    cy: (height * props.centerY) / 100,
    sharp: (short * props.focus) / 100,
    fade: (short * props.fade) / 100,
    angle: props.angle,
  };
  const mask =
    props.method === 'field'
      ? fieldMask(width, height, props.pins)
      : props.method === 'iris'
        ? irisMask(width, height, zone, props.stretch / 100)
        : tiltShiftMask(width, height, zone);
  return withPixels(input, (data) => data.set(mixByMask(levels, mask)));
}

/**
 * Lens Blur by depth: copies lens-blurred to a quarter, half, three
 * quarters and all of the strength, mixed by how far each pixel's depth
 * is from what is in focus, which never colors what is not
 * (`filters/depth-blur.ts`).
 */
/** Rows of what was painted read at a time. */
const BAND = 512;

/** Lays the strokes painted sharp or blurry over how blurred each pixel is. */
function layStrokes(
  amount: Float32Array,
  strokes: Props['focusStrokes'],
  width: number,
  height: number,
) {
  if (!strokes.length) return;
  const [, paint] = createCanvas(width, height);
  paintStrokes(paint, strokes, width, height);
  for (let top = 0; top < height; top += BAND) {
    const rows = Math.min(BAND, height - top);
    const { data } = paint.getImageData(0, top, width, rows);
    layPainted(amount, data, top * width);
  }
}

async function blurByDepth(
  input: ImageBitmap,
  props: Props,
  context: RenderContext,
) {
  const { width, height } = input;
  const amount = await onSceneDepth(
    input,
    context,
    async (picture, { map, back }) => {
      context.check();
      context.status('Blurring by depth…');
      return depthAmount(await fineDepth(picture, map), back, width, height, {
        focus: props.focalDepth,
        range: props.depthRange,
        fade: props.depthFade,
      });
    },
  );
  layStrokes(amount, props.focusStrokes, width, height);
  const radius = (Math.min(width, height) * props.radius) / 100;
  const levels = await taken(
    sharpKeptLevels(readPixels(input), width, height, amount, radius, {
      highlights: props.highlights,
      level: props.highlightLevel,
      iris: irisOf(props),
    }),
    () => {
      context.check();
      return true;
    },
  );
  return withPixels(input, (data) => data.set(mixByMask(levels, amount)));
}

export const renderBlur: LayerRenderer<typeof blur.props> = async (
  input,
  props,
  context,
) => {
  if (props.method === 'depth') {
    return withinRegion(input, await blurByDepth(input, props, context), props);
  }
  if (
    props.method === 'tilt-shift' ||
    props.method === 'iris' ||
    props.method === 'field'
  ) {
    if (
      props.method === 'field' &&
      fieldIsSlow(input.width, input.height, props.pins)
    )
      context.status('Blurring between the pins…');
    return withinRegion(input, blurGallery(input, props), props);
  }
  if (!props.method || props.method === 'gaussian') {
    const radius = (Math.min(input.width, input.height) * props.radius) / 100;
    return withinRegion(input, blurCanvas(input, radius), props);
  }
  // A lens mixes light as light does; the others mix the picture's values.
  const linear = props.method === 'lens';
  const blurred = withPixels(input, (data, width, height) =>
    fromPlanes(
      blurPlanes(toPlanes(data, width, height, linear), props),
      data,
      linear,
    ),
  );
  return withinRegion(input, blurred, props);
};
