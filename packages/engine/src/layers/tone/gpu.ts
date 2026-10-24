import { blurPicture } from '../../render/gpu/blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { CURVE_SAMPLES } from '../../render/gpu/tables';
import { areaGains, toneWidth } from './curves';
import type { tone } from './spec';

/*
 * Worker only. Shadows/Highlights on the GPU (`render.ts`): each pixel's
 * gain read off the curve at its area's brightness (the picture blurred
 * by the radius, a share of the long side, at full size), then whites and
 * blacks, in floats. The area's brightness is read in 0–1; a pixel's own
 * values go on past it.
 */

const TONE: PixelPass = {
  name: 'tone',
  values: ['local', 'count', 'whites', 'blacks'],
  table: true,
  pictures: ['area'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  var rgb = color.rgb;
  if (values.local == 1.0) {
    let around = clamp(luma_of(textureLoad(area, here, 0).rgb), 0.0, 1.0);
    rgb *= curve_at(around, 0u, u32(values.count));
  }
  if (values.whites != 0.0 || values.blacks != 0.0) {
    let l = luma_of(rgb);
    let t = clamp(l, 0.0, 1.0);
    let u = 1.0 - t;
    let shift = values.whites * 0.3 * t * t * t + values.blacks * 0.3 * u * u * u;
    // Scale bright pixels to keep their color; shift dark ones evenly so
    // their noise isn't multiplied. Both move brightness by shift.
    let scaled = select(0.0, min(1.0, l * 255.0 / 64.0), l > 0.0);
    let gain = select(1.0, (l + shift) / l, scaled > 0.0);
    rgb = scaled * rgb * gain + (1.0 - scaled) * (rgb + shift);
  }
  return vec4f(rgb, color.a);
}
`,
};

export const gpuTone: GpuRenderer<typeof tone.props> = (
  input,
  props,
  { device },
) => {
  const shadows = props.shadows / 100;
  const highlights = props.highlights / 100;
  const whites = props.whites / 100;
  const blacks = props.blacks / 100;
  if (!shadows && !highlights && !whites && !blacks) return input;
  const local = shadows !== 0 || highlights !== 0;
  const area = local
    ? blurPicture(
        device,
        input,
        (props.radius / 100) * Math.max(input.width, input.height),
      )
    : input;
  const out = runPixelPass(
    device,
    TONE,
    input,
    { local: local ? 1 : 0, count: CURVE_SAMPLES, whites, blacks },
    {
      table: areaGains(
        shadows,
        highlights,
        toneWidth(props.shadowsTone),
        toneWidth(props.highlightsTone),
        CURVE_SAMPLES,
      ),
      pictures: { area },
    },
  );
  if (area !== input) closePicture(device, area);
  return out;
};
