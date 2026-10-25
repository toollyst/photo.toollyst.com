import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  copyInto,
  copyOfPicture,
  type Picture,
  pictureBytes,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { strokeCoverage } from '../../render/retouch';
import {
  drawnSoFar,
  keepDrawn,
  pictureKey,
  settingsKey,
  strokeKeys,
} from '../../render/stroke-cache';
import { clipBox } from '../../retouch/pixels';
import { strokeBounds } from '../../retouch/strokes';
import { dodge } from './spec';

/*
 * Worker only. Dodge, burn and sponge on the GPU (`render.ts`,
 * `retouch/tone.ts`): stroke by stroke onto a clear picture the engine
 * lays over the input, each stroke reading what shows as the strokes
 * before it left it and painting the toned colors through its brush (the
 * canvas draws the brush's shape), in floats.
 */

const MODES: Record<string, number> = {
  dodge: 0,
  burn: 1,
  desaturate: 2,
  saturate: 3,
};
const RANGES: Record<string, number> = {
  shadows: 0,
  midtones: 1,
  highlights: 2,
};

const CLEAR: PixelPass = {
  name: 'clear',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0); }
`,
};

/**
 * One stroke over its box (the pass's size; its input the brush's
 * coverage there): what was painted, taken back under the brush or with
 * the toned picture painted over it.
 */
const STROKE: PixelPass = {
  name: 'tone stroke',
  values: ['x', 'y', 'erase', 'all', 'mode', 'range', 'k'],
  pictures: ['picture', 'under', 'painted'],
  code: /* wgsl */ `
fn over(top: vec4f, bottom: vec4f) -> vec4f {
  let a = top.a + bottom.a * (1.0 - top.a);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((top.rgb * top.a + bottom.rgb * bottom.a * (1.0 - top.a)) / a, a);
}
// How much a brightness (0–1) is in the range (\`rangeWeight\`).
fn in_range(l: f32) -> f32 {
  if (values.range == 0.0) { return (1.0 - l) * (1.0 - l); }
  if (values.range == 2.0) { return l * l; }
  return 4.0 * l * (1.0 - l);
}
fn toned(c: vec3f) -> vec3f {
  let gray = luma_of(c);
  if (values.mode < 2.0) {
    let amount = 0.5 * values.k * in_range(gray);
    return select(c * (1.0 - amount), c + (1.0 - c) * amount, values.mode == 0.0);
  }
  let factor = select(1.0 - values.k, 1.0 + values.k, values.mode == 3.0);
  return gray + (c - gray) * factor;
}
fn pixel(brush: vec4f) -> vec4f {
  let at = here + vec2u(u32(values.x), u32(values.y));
  let c = brush.a;
  let before = textureLoad(painted, at, 0);
  if (values.erase == 1.0) { return vec4f(before.rgb, before.a * (1.0 - c)); }
  var shows = textureLoad(picture, at, 0);
  if (values.all == 1.0) { shows = over(shows, textureLoad(under, at, 0)); }
  let read = over(before, shows);
  return over(vec4f(toned(read.rgb), read.a * c), before);
}
`,
};

export const gpuDodge: GpuRenderer<typeof dodge.props> = (
  input,
  props,
  { device, under },
) => {
  const { width, height } = input;
  const all = props.sample === 'all' && under ? 1 : 0;
  // What the earlier strokes painted, kept: a new stroke paints only
  // itself over it (`render/stroke-cache.ts`). Every stroke reads the picture.
  const keys = strokeKeys(
    `gpu dodge ${width}x${height} ${settingsKey(dodge.props, props, 'strokes')} ${pictureKey(input)} ${all ? pictureKey(under) : ''}`,
    props.strokes,
  );
  const start = drawnSoFar<Picture>(keys);
  const painted = start
    ? copyOfPicture(device, start.value)
    : runPixelPass(device, CLEAR, input, {});
  for (const stroke of props.strokes.slice(start?.done ?? 0)) {
    const box = clipBox(strokeBounds(stroke, width, height), width, height);
    if (!box) continue;
    const brush = pictureOfBitmap(
      device,
      strokeCoverage(stroke, box, width, height),
    );
    const part = runPixelPass(
      device,
      STROKE,
      brush,
      {
        x: box.x,
        y: box.y,
        erase: stroke.erase ? 1 : 0,
        all,
        mode: MODES[props.mode] ?? 0,
        range: RANGES[props.range] ?? 1,
        k: Math.max(0, Math.min(1, props.exposure / 100)),
      },
      {
        pictures: {
          picture: input,
          under: all && under ? under : input,
          painted,
        },
      },
    );
    closePicture(device, brush);
    copyInto(device, part, painted, box.x, box.y);
    closePicture(device, part);
  }
  if (props.strokes.length > (start?.done ?? 0)) {
    const kept = copyOfPicture(device, painted);
    keepDrawn(keys, start?.done ?? null, kept, pictureBytes(kept), (picture) =>
      closePicture(device, picture),
    );
  }
  return painted;
};
