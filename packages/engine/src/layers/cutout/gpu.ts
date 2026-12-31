import {
  contactShadow,
  type ShadowPart,
  subjectBox,
} from '../../core/area/subject';
import { blendPictures } from '../../render/gpu/blend';
import { blurPicture, boxBlurPicture } from '../../render/gpu/blur';
import { rgbaOf } from '../../render/gpu/color';
import { defringedPicture } from '../../render/gpu/decontaminate';
import { emptyPicture } from '../../render/gpu/empty';
import { guidedLine, WGSL_GUIDED_PLANE } from '../../render/gpu/guided';
import { subjectMaskOf } from '../../render/gpu/model-input';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { subjectPicture } from '../../render/gpu/subject';
import {
  backgroundBlur,
  edgeSpan,
  REFINE_EPS,
  refineRadius,
  shadowCoverage,
} from './edge';
import type { cutout } from './spec';

/*
 * Worker only. Cutout on the GPU (`render.ts`): the subject model sees the
 * picture in 8 bits (`subjectMaskOf`), its grid is read over the picture in
 * floats (`subjectPicture`), and the edge, the cut, Defringe, the shadow
 * and the background are worked out in floats from there, nothing rounded
 * between. The subject keeps the picture's colors past 0–1.
 */

/** The mask (alpha) as the plane to refine, its guide the picture's gray. */
const REFINE_PLANES: PixelPass = {
  name: 'cutout: refine planes',
  values: [],
  pictures: ['mask'],
  code: /* wgsl */ `
${WGSL_GUIDED_PLANE}
fn pixel(color: vec4f) -> vec4f {
  return guided_plane(textureLoad(mask, here, 0).a, gray601_of(color.rgb));
}
`,
};

/** What the picture is shown through: the mask (source-in), or what it leaves, for the background's blur. */
const THROUGH = { subject: 'm', background: '1.0 - m' };

/**
 * The picture through its mask, whose soft edge is pushed toward a clean
 * cut (`edgeCurve`): `soft` is the mask as the model gave it (alpha), or
 * where it is `refined` the line that gives it from the picture's gray
 * (`guidedLine`).
 */
const throughMask = (
  shown: keyof typeof THROUGH,
  refined: boolean,
): PixelPass => ({
  name: `cutout: ${shown}`,
  values: ['low', 'high'],
  pictures: ['soft'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let s = textureLoad(soft, here, 0);
  let own = ${refined ? 'clamp(s.r * gray601_of(color.rgb) + s.g, 0.0, 1.0)' : 's.a'};
  let t = clamp((own - values.low) / (values.high - values.low), 0.0, 1.0);
  let m = t * t * (3.0 - 2.0 * t);
  return vec4f(color.rgb, color.a * (${THROUGH[shown]}));
}
`,
});

/**
 * The blurred background (`blurredBackground`): each pixel the mean of its
 * background neighbours (`input`, blurred weighted), the plain blur where
 * there is little background near (deep inside a large subject); opaque.
 */
const BACKGROUND: PixelPass = {
  name: 'cutout: background',
  values: [],
  pictures: ['plain'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let blurred = textureLoad(plain, here, 0).rgb;
  let k = min(1.0, color.a * 8.0);
  return vec4f(color.rgb * k + blurred * (1.0 - k), 1.0);
}
`,
};

/** A blurred shadow part (its alpha) laid black at (`x`, `y`) over the picture, at `alpha`. */
const SHADOW: PixelPass = {
  name: 'cutout: shadow',
  values: ['x', 'y', 'alpha'],
  pictures: ['part'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let p = vec2i(here) - vec2i(i32(values.x), i32(values.y));
  let size = vec2i(textureDimensions(part));
  if (any(p < vec2i(0)) || any(p >= size)) { return color; }
  let a = textureLoad(part, vec2u(p), 0).a * values.alpha;
  let shown = a + color.a * (1.0 - a);
  if (shown <= 0.0) { return vec4f(0.0); }
  return vec4f(color.rgb * color.a * (1.0 - a) / shown, shown);
}
`,
};

/** `blurPicture`, the picture itself let go unless it is what comes back. */
function blurredOf(device: GPUDevice, picture: Picture, sigma: number) {
  const out = blurPicture(device, picture, sigma);
  if (out !== picture) closePicture(device, picture);
  return out;
}

/** The background blurred behind the subject, `radius` px: `behind` is the picture without it, let go. */
function blurredBackground(
  device: GPUDevice,
  input: Picture,
  behind: Picture,
  radius: number,
): Picture {
  const own = blurredOf(device, behind, radius);
  const plain = blurPicture(device, input, radius);
  const out = runPixelPass(
    device,
    BACKGROUND,
    own,
    {},
    { pictures: { plain } },
  );
  closePicture(device, own);
  if (plain !== input) closePicture(device, plain);
  return out;
}

/** The shadow's parts laid black over `ground`, each blurred in floats. */
function withShadow(
  device: GPUDevice,
  ground: Picture,
  parts: readonly ShadowPart[],
): Picture {
  let out = ground;
  for (const part of parts) {
    const { canvas, x, y } = shadowCoverage(part);
    const shape = pictureOfBitmap(device, canvas);
    canvas.width = 0;
    const soft = boxBlurPicture(device, shape, part.blur);
    if (soft !== shape) closePicture(device, shape);
    const next = runPixelPass(
      device,
      SHADOW,
      out,
      { x, y, alpha: part.alpha },
      { pictures: { part: soft } },
    );
    closePicture(device, soft);
    closePicture(device, out);
    out = next;
  }
  return out;
}

export const gpuCutout: GpuRenderer<typeof cutout.props> = async (
  input,
  props,
  { device, status, scale },
) => {
  // Changing the background or edges reuses the model's mask.
  const grid = await subjectMaskOf(device, input, status);
  const { width, height } = input;
  const refined = props.refine > 0;
  const blurs = props.background === 'blur';
  // The model's grid over the photo, then its edge shaped at full size.
  let soft = subjectPicture(device, grid, input);
  if (refined) {
    const planes = runPixelPass(
      device,
      REFINE_PLANES,
      input,
      {},
      { pictures: { mask: soft } },
    );
    closePicture(device, soft);
    const radius = refineRadius(width, height, props.refine);
    soft = guidedLine(device, planes, radius, REFINE_EPS);
  }
  const through = (shown: keyof typeof THROUGH) =>
    runPixelPass(
      device,
      throughMask(shown, refined),
      input,
      edgeSpan(props.edge),
      { pictures: { soft } },
    );
  let subject = through('subject');
  const behind = blurs ? through('background') : null;
  closePicture(device, soft);
  if (props.defringe > 0) {
    const clean = await defringedPicture(
      device,
      subject,
      props.defringe * scale,
    );
    if (clean !== subject) closePicture(device, subject);
    subject = clean;
  }
  const box = blurs ? null : subjectBox(grid);
  const shadow = box
    ? contactShadow(
        {
          x: box.x * width,
          y: box.y * height,
          width: box.width * width,
          height: box.height * height,
        },
        {
          strength: props.shadow,
          size: props.shadowSize,
          softness: props.shadowSoftness,
        },
        height,
      )
    : [];
  if (props.background === 'transparent' && !shadow.length) return subject;
  let ground = behind
    ? blurredBackground(
        device,
        input,
        behind,
        backgroundBlur(width, height, props.blur),
      )
    : emptyPicture(
        device,
        width,
        height,
        props.background === 'color' ? rgbaOf(props.color) : undefined,
      );
  ground = withShadow(device, ground, shadow);
  const out = blendPictures(device, ground, subject, 100, 'source-over', true);
  closePicture(device, ground);
  closePicture(device, subject);
  return out;
};
