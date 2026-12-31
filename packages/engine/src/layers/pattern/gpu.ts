import { type PatternName, patternSize } from '../../core/paint/pattern';
import {
  builtInPatternPicture,
  patternPicture,
} from '../../render/gpu/paint/paint';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { patternPlace } from '../../style/paint';
import type { pattern } from './spec';

/*
 * Worker only. A pattern fill on the GPU (`render.ts`): the same tile (a
 * built-in one, `core/paint/pattern.ts`, or the picture), each pixel read
 * from its place on it as the canvas pattern's transform puts it (turned
 * about the shifted origin, `side` pixels a repeat), between texels, in
 * floats. The engine lays it over the picture as an overlay.
 */

export const gpuPattern: GpuRenderer<typeof pattern.props> = async (
  input,
  props,
  { device, scale, asset },
) => {
  const { width, height } = input;
  /** A pixel's place on a tile of `tile`'s pixels, `side` pixels a repeat. */
  const placeOn = (side: number, tile: { width: number; height: number }) =>
    patternPlace(
      side,
      props.angle,
      {
        x: (props.offsetX / 100) * side,
        y: ((props.offsetY / 100) * side * tile.height) / tile.width,
      },
      tile.width,
    );
  if (props.pattern === 'image') {
    if (!props.image) throw new Error('This pattern has no picture.');
    const pixels = asset ? await asset(props.image) : null;
    if (!pixels) throw new Error('This pattern’s picture is missing.');
    // The picture's own pixels, as small as the preview is. It is kept by
    // whoever gave it: only read here.
    const side = (pixels.width * props.scale * scale) / 100;
    const place = placeOn(side, pixels);
    return patternPicture(device, pixels, place, width, height);
  }
  const side = (Math.min(width, height) * props.size) / 100;
  const size = patternSize(side);
  return builtInPatternPicture(
    device,
    {
      name: props.pattern as PatternName,
      side,
      color: props.color,
      background: props.background,
    },
    placeOn(side, { width: size, height: size }),
    width,
    height,
  );
};
