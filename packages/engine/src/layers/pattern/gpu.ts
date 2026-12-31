import { type PatternName, patternTile } from '../../core/paint/pattern';
import { patternPicture } from '../../render/gpu/paint/paint';
import {
  closePicture,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { patternPlace } from '../../style/paint';
import type { pattern } from './spec';

/*
 * Worker only. A pattern fill on the GPU (`render.ts`): the same tile (a
 * built-in one drawn by `patternTile`, or the picture), each pixel read
 * from its place on it as the canvas pattern's transform puts it (turned
 * about the shifted origin, `side` pixels a repeat), between texels, in
 * floats. The engine lays it over the picture as an overlay.
 */

export const gpuPattern: GpuRenderer<typeof pattern.props> = async (
  input,
  props,
  { device, scale, asset },
) => {
  let tile: Picture;
  let side: number;
  if (props.pattern === 'image') {
    if (!props.image) throw new Error('This pattern has no picture.');
    const pixels = asset ? await asset(props.image) : null;
    if (!pixels) throw new Error('This pattern’s picture is missing.');
    // The asset's picture is kept by whoever gave it: only read here.
    tile = pixels;
    // The picture's own pixels, as small as the preview is.
    side = (pixels.width * props.scale * scale) / 100;
  } else {
    side = (Math.min(input.width, input.height) * props.size) / 100;
    const drawn = patternTile(
      props.pattern as PatternName,
      side,
      props.color,
      props.background,
    );
    // A plain loop: `Float32Array.from` with a map takes seconds on a big tile.
    const floats = new Float32Array(drawn.data.length);
    for (let i = 0; i < floats.length; i++) floats[i] = drawn.data[i] / 255;
    tile = pictureOfFloats(device, drawn.width, drawn.height, floats);
  }
  const place = patternPlace(
    side,
    props.angle,
    {
      x: (props.offsetX / 100) * side,
      y: ((props.offsetY / 100) * side * tile.height) / tile.width,
    },
    tile.width,
  );
  const out = patternPicture(device, tile, place, input.width, input.height);
  if (props.pattern !== 'image') closePicture(device, tile);
  return out;
};
