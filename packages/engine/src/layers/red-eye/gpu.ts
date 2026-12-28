import { type PixelTest, testedBoxesOf } from '../../render/gpu/bounds';
import { floatsOf, type PictureBox, withPart } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { eyePart, fixPupil, pupilIn } from '../../retouch/eyes';
import {
  fixRedEyeIn,
  redEyeBounds,
  redEyeReadBox,
  SPOT_LEAST,
} from '../../retouch/red-eye';
import type { redEye } from './spec';

/*
 * Worker only. Red Eye and Pet Eye for the GPU engine
 * (`retouch/red-eye.ts`): finding the pupils is a walk over joined
 * patches, so it is done on the CPU by the same function in unrounded
 * levels. The GPU first finds, within the area, the pixels that could be
 * a spot (a little more than the CPU's own test lets through): with none
 * to start a patch the picture is left as it is, and for a person's eyes
 * only the box round them, as far out as a pupil and its soft edge
 * reach, is read off the GPU, fixed and put back. A pet's eye-shine is
 * found against the whole area's middle light, so all of it is read.
 */

/**
 * The pixels in the area (`values`: left, top, right, bottom) that could
 * be a spot (`SPOT_LEAST`'s levels, a little under, as float rounding
 * may move them): 2 where one could start a patch, 1 where one could
 * only grow it.
 */
const spotTest = (kind: 'red' | 'pet'): PixelTest => ({
  name: `red eye: could be a spot (${kind})`,
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  let p = vec2f(at);
  if (p.x < values.x || p.y < values.y || p.x >= values.z || p.y >= values.w) { return 0u; }
  let r = c.r * 255.0;
  let g = c.g * 255.0;
  let b = c.b * 255.0;
${
  kind === 'red'
    ? `  let rest = (g + b) / 2.0;
  if (r < ${SPOT_LEAST.red - 0.01} || r < rest * ${SPOT_LEAST.over} - 0.01 - abs(rest) * 1e-5) { return 0u; }
  let k = (r - rest) / max(1.0, r);
  if (k >= ${SPOT_LEAST.start * 0.6 - 1e-3}) { return 2u; }
  if (k >= ${SPOT_LEAST.grow * 0.6 - 1e-3}) { return 1u; }
  return 0u;`
    : `  let light = 0.3 * r + 0.59 * g + 0.11 * b;
  if (light >= ${SPOT_LEAST.shine + SPOT_LEAST.start * 70 - 0.01}) { return 2u; }
  if (light >= ${SPOT_LEAST.shine + SPOT_LEAST.grow * 70 - 0.01}) { return 1u; }
  return 0u;`
}
}
`,
});

const TESTS = { red: spotTest('red'), pet: spotTest('pet') };

/** The smallest box holding both (either may be null). */
function union(a: PictureBox | null, b: PictureBox | null): PictureBox | null {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

export const gpuRedEye: GpuRenderer<typeof redEye.props> = async (
  input,
  { eyes, area, pupil, darken, type, catchlight },
  { device },
) => {
  const { width, height } = input;
  if (eyes.length) {
    const settings = { pupil, darken, kind: type, catchlight };
    const levelsOf = async (from: typeof input, box: PictureBox) =>
      (await floatsOf(device, from, box)).map((v) => v * 255);
    const found = await Promise.all(
      eyes.map(async (eye) => {
        const { circle, box } = eyePart(eye, width, height);
        if (box.width < 3 || box.height < 3) return null;
        const levels = await levelsOf(input, box);
        const { width: w, height: h } = box;
        const its = pupilIn(levels, w, h, circle, settings.kind);
        return its && { its, box };
      }),
    );
    let out = input;
    for (const each of found) {
      if (!each) continue;
      const levels = await levelsOf(out, each.box);
      fixPupil(levels, each.box.width, each.its, settings);
      const part = levels.map((v) => v / 255);
      out = await withPart(device, out, each.box, part);
    }
    return out;
  }
  const bounds = redEyeBounds(width, height, {
    x: area.x * width,
    y: area.y * height,
    width: area.width * width,
    height: area.height * height,
  });
  if (bounds.width < 2 || bounds.height < 2) return input;
  const kind = type as 'red' | 'pet';
  const shortSide = Math.min(width, height);
  const { sure, maybe } = await testedBoxesOf(device, input, TESTS[kind], [
    bounds.x,
    bounds.y,
    bounds.x + bounds.width,
    bounds.y + bounds.height,
  ]);
  // Nothing could start a patch: no pupil is found.
  if (!sure) return input;
  // Every patch is inside the spots' box, and what a pupil changes within
  // a fix's reach of it.
  const box =
    kind === 'red'
      ? redEyeReadBox(bounds, union(sure, maybe) as PictureBox, shortSide)
      : bounds;
  const levels = await floatsOf(device, input, box);
  for (let i = 0; i < levels.length; i++) levels[i] *= 255;
  const found = fixRedEyeIn(
    levels,
    box.width,
    { x: 0, y: 0, width: box.width, height: box.height },
    shortSide,
    { pupil, darken, kind, catchlight },
  );
  if (!found) return input;
  for (let i = 0; i < levels.length; i++) levels[i] /= 255;
  return withPart(device, input, box, levels);
};
