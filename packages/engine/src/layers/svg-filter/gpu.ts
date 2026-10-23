import { readSvgFilter, svgFilterFloats } from '../../filters/svg-filter';
import { onPlanes } from '../../render/gpu/planes';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { svgFilter } from './spec';

/*
 * Worker only. An SVG filter for the GPU engine (`render.ts`): the same
 * primitives (`filters/svg-filter.ts`) on the picture's premultiplied
 * floats, unrounded, through the CPU bridge until they have passes of
 * their own.
 */

export const gpuSvgFilter: GpuRenderer<typeof svgFilter.props> = (
  input,
  props,
  { device, scale },
) => {
  const space = {
    scale: props.unit * scale,
    originX: props.originX,
    originY: props.originY,
  };
  if (!readSvgFilter(props.filter) || !(space.scale > 0)) return input;
  return onPlanes(device, input, ({ width, height, data }) => {
    // Planes are 0–255, the filter works on 0–1: plain loops, in place.
    for (let i = 0; i < data.length; i++) data[i] /= 255;
    const out = svgFilterFloats(data, width, height, props.filter, space);
    const result = out ?? data;
    for (let i = 0; i < result.length; i++) result[i] *= 255;
    return { width, height, data: result };
  });
};
