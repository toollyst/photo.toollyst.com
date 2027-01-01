import { noiseRamp } from '../../core/paint/noise-gradient';
import { gradientStops } from '../../core/paint/paint-geometry';
import { blendPictures } from '../../render/gpu/blend';
import { gradientPicture } from '../../render/gpu/paint/paint';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { noiseGradientOf } from '../noise-gradient';
import { gradientLayerField } from './field';
import type { gradient } from './spec';

/*
 * Worker only. The gradient layer on the GPU (`render.ts`): every shape
 * worked out where each pixel is (`gradientLayerField`), its colors mixed
 * straight between the stops as the canvas mixes them (or read between a
 * noise gradient's 256), in floats, then laid over the picture with its
 * Mix as the canvas composites it.
 */

export const gpuGradient: GpuRenderer<typeof gradient.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const noise = noiseGradientOf(props);
  const paint = gradientPicture(
    device,
    width,
    height,
    gradientLayerField(props, width, height),
    noise
      ? { ramp: noiseRamp(noise) }
      : {
          stops: gradientStops(
            props.from,
            props.stops,
            props.to,
            props.between,
          ),
        },
  );
  const out = blendPictures(device, input, paint, 100, props.mix, true);
  closePicture(device, paint);
  return out;
};
