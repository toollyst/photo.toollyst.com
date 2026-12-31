import type { LevelTileSink } from '../../core/pixels/tiles';
import type { LevelPixels } from '../../retouch/pixels';
import { type PixelPass, runPixelPass } from './pass';
import {
  closePicture,
  copyInto,
  newPicture,
  type Picture,
  pictureOfLevels,
} from './picture';

/*
 * Worker only. Where a model's tiles go on the GPU engine (`core/pixels/tiles.ts`'s
 * `runTiles`): each tile up as it was drawn, unrounded, faded in over the
 * tiles before it across their overlap as `blendTile` fades, on the GPU.
 * Only the tile's part of the picture is worked on, then copied in.
 */

/** The tile (input) over what is there (`under`, its corner at `x`, `y`) across the overlaps. */
const LAY: PixelPass = {
  name: 'tile: lay',
  values: ['x', 'y', 'left', 'top'],
  pictures: ['under'],
  code: /* wgsl */ `
fn ramp(at: f32, length: f32) -> f32 {
  return select(1.0, (at + 0.5) / length, at < length);
}
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(here);
  let w = ramp(p.y, values.top) * ramp(p.x, values.left);
  let below = textureLoad(under, here + vec2u(u32(values.x), u32(values.y)), 0);
  return color * w + below * (1.0 - w);
}
`,
};

/** The tiles laid into a `width` × `height` picture (`picture`, its colors only; every pixel gets a tile). */
export class GpuTileSink implements LevelTileSink {
  readonly picture: Picture;

  constructor(
    private readonly device: GPUDevice,
    width: number,
    height: number,
  ) {
    this.picture = newPicture(device, width, height);
  }

  lay(tile: LevelPixels, x: number, y: number, left: number, top: number) {
    const part = pictureOfLevels(this.device, tile);
    if (!left && !top) {
      copyInto(this.device, part, this.picture, x, y);
      closePicture(this.device, part);
      return;
    }
    const laid = runPixelPass(
      this.device,
      LAY,
      part,
      { x, y, left, top },
      { pictures: { under: this.picture } },
    );
    closePicture(this.device, part);
    copyInto(this.device, laid, this.picture, x, y);
    closePicture(this.device, laid);
  }
}

/**
 * What a model saw clipped away (each color less its 0–1 part: light past
 * white, colors past sRGB), to put back on what it drew; opaque.
 */
export const PAST_RANGE: PixelPass = {
  name: 'model: past range',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb - clamp(color.rgb, vec3f(0.0), vec3f(1.0)), 1.0);
}
`,
};
