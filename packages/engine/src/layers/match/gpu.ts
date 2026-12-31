import { colorStats, relightGains } from '../../core/color/color-match';
import { FULL_RECT, overlapRect } from '../../core/place/geometry';
import {
  countedLevels,
  MATCH_VALUES,
  matchValues,
  WGSL_LIT,
  WGSL_MATCH,
} from '../../render/gpu/color-match';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { coverageOf, referenceLayer, referenceOf } from './reference';
import type { match } from './spec';

/*
 * Worker only. Match Color on the GPU (`render.ts`): each photo's numbers
 * counted on a small copy of its area, each pixel the mean of what it
 * covers, from unrounded floats; then each pixel moved in Oklab by the
 * same transfer, unclipped, so a reference lighter or more colorful than
 * sRGB holds is matched as it is. Or lit by the reference's light in place
 * of what is measured (`relight`).
 */

const MATCH: PixelPass = {
  name: 'match color',
  values: MATCH_VALUES,
  code: /* wgsl */ `
${WGSL_MATCH}
fn pixel(color: vec4f) -> vec4f { return matched(color); }
`,
};

const RELIGHT: PixelPass = {
  name: 'relight',
  values: ['red', 'green', 'blue'],
  code: /* wgsl */ `
${WGSL_LIT}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(
    encoded_of(lit(linear_of(color.r), values.red)),
    encoded_of(lit(linear_of(color.g), values.green)),
    encoded_of(lit(linear_of(color.b), values.blue)),
    color.a,
  );
}
`,
};

export const gpuMatch: GpuRenderer<typeof match.props> = async (
  input,
  props,
  { device, photo, layer },
) => {
  const own = await referenceLayer<Picture>(props.layer, layer);
  try {
    const picture = own ?? referenceOf(props.photos, photo);
    if (!picture && !props.neutralize) return input;
    // Light is of all that is there, its whites as well.
    const keeps = props.how === 'light' ? false : props.keepWhites;
    const area = overlapRect(props.area, FULL_RECT) ?? FULL_RECT;
    const counted = await countedLevels(device, input, area);
    const shown = await referenceLayer<Picture>(props.within, layer);
    const cover =
      shown &&
      coverageOf((await countedLevels(device, shown, area, counted)).data);
    if (shown) closePicture(device, shown);
    const here = colorStats(counted, keeps, cover ?? undefined);
    const taken = picture
      ? colorStats(
          await countedLevels(device, picture, props.referenceArea),
          keeps,
        )
      : here;
    if (!taken || !here) return input;
    // Neutral: the colors centered on grey, the reference's spread and light kept.
    const reference = props.neutralize
      ? { ...taken, mean: [taken.mean[0], 0, 0] as typeof taken.mean }
      : taken;
    const amounts = { light: props.light / 100, color: props.color / 100 };
    if (props.how === 'light') {
      const [red, green, blue] = relightGains(here, reference, amounts);
      return runPixelPass(device, RELIGHT, input, { red, green, blue });
    }
    return runPixelPass(
      device,
      MATCH,
      input,
      matchValues(
        here,
        reference,
        amounts.light,
        amounts.color,
        props.keepWhites,
      ),
    );
  } finally {
    if (own) closePicture(device, own);
  }
};
