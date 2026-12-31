import { colorStats } from '../../core/color/color-match';
import { FULL_RECT, overlapRect } from '../../core/place/geometry';
import {
  countedLevels,
  MATCH_VALUES,
  matchValues,
  WGSL_MATCH,
} from '../../render/gpu/color-match';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { referenceOf } from './reference';
import type { match } from './spec';

/*
 * Worker only. Match Color on the GPU (`render.ts`): each photo's numbers
 * counted on a small copy of its area, each pixel the mean of what it
 * covers, from unrounded floats; then each pixel moved in Oklab by the
 * same transfer, unclipped, so a reference lighter or more colorful than
 * sRGB holds is matched as it is.
 */

const MATCH: PixelPass = {
  name: 'match color',
  values: MATCH_VALUES,
  code: /* wgsl */ `
${WGSL_MATCH}
fn pixel(color: vec4f) -> vec4f { return matched(color); }
`,
};

export const gpuMatch: GpuRenderer<typeof match.props> = async (
  input,
  props,
  { device, photo },
) => {
  const picture = referenceOf(props.photos, photo);
  if (!picture && !props.neutralize) return input;
  const own = colorStats(
    await countedLevels(
      device,
      input,
      overlapRect(props.area, FULL_RECT) ?? FULL_RECT,
    ),
    props.keepWhites,
  );
  const taken = picture
    ? colorStats(
        await countedLevels(device, picture, props.referenceArea),
        props.keepWhites,
      )
    : own;
  if (!taken || !own) return input;
  // Neutral: the colors centered on grey, the reference's spread and light kept.
  const reference = props.neutralize
    ? { ...taken, mean: [taken.mean[0], 0, 0] as typeof taken.mean }
    : taken;
  return runPixelPass(
    device,
    MATCH,
    input,
    matchValues(
      own,
      reference,
      props.light / 100,
      props.color / 100,
      props.keepWhites,
    ),
  );
};
