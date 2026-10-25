import { contactShadow, type ShadowPart, subjectBox } from '../../core/subject';
import { blendPictures } from '../../render/gpu/blend';
import { blurPicture, boxBlurPicture } from '../../render/gpu/blur';
import { rgbaOf } from '../../render/gpu/color';
import { defringedPicture } from '../../render/gpu/decontaminate';
import { emptyPicture } from '../../render/gpu/empty';
import { guidedPicture } from '../../render/gpu/guided';
import { modelViewOf } from '../../render/gpu/model-input';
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
import { cachedSubjectMask } from './segment';
import type { cutout } from './spec';

/*
 * Worker only. Cutout on the GPU (`render.ts`): the subject model sees the
 * picture in 8 bits (`modelViewOf`), its grid is read over the picture in
 * floats (`subjectPicture`), and the edge, the cut, Defringe, the shadow
 * and the background are worked out in floats from there, nothing rounded
 * between. The subject keeps the picture's colors past 0–1.
 */

/** The mask (alpha) as the plane to refine (red), its guide the picture's gray (alpha). */
const REFINE_PLANES: PixelPass = {
  name: 'cutout: refine planes',
  values: [],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(textureLoad(mask, here, 0).a, 0.0, 0.0, gray601_of(color.rgb));
}
`,
};

/** The mask's soft edge pushed toward a clean cut (`edgeCurve`), from its alpha or a refined red. */
const EDGE: PixelPass = {
  name: 'cutout: edge',
  values: ['low', 'high', 'red'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = select(color.a, clamp(color.r, 0.0, 1.0), values.red == 1.0);
  let t = clamp((m - values.low) / (values.high - values.low), 0.0, 1.0);
  return vec4f(0.0, 0.0, 0.0, t * t * (3.0 - 2.0 * t));
}
`,
};

/** The picture shown through the mask (source-in). */
const CUT: PixelPass = {
  name: 'cutout: cut',
  values: [],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb, color.a * textureLoad(mask, here, 0).a);
}
`,
};

/** The picture weighted by how much background each pixel is, for its blur. */
const BEHIND: PixelPass = {
  name: 'cutout: behind',
  values: [],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb, color.a * (1.0 - textureLoad(mask, here, 0).a));
}
`,
};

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

/** `picture` through a pass, the old one let go. */
function then(
  device: GPUDevice,
  picture: Picture,
  pass: PixelPass,
  values: Record<string, number> = {},
): Picture {
  const out = runPixelPass(device, pass, picture, values);
  closePicture(device, picture);
  return out;
}

/** `blurPicture`, the picture itself let go unless it is what comes back. */
function blurredOf(device: GPUDevice, picture: Picture, sigma: number) {
  const out = blurPicture(device, picture, sigma);
  if (out !== picture) closePicture(device, picture);
  return out;
}

/** The background blurred behind the subject (`mask`), `radius` px. */
function blurredBackground(
  device: GPUDevice,
  input: Picture,
  mask: Picture,
  radius: number,
): Picture {
  const behind = runPixelPass(
    device,
    BEHIND,
    input,
    {},
    { pictures: { mask } },
  );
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
  const grid = await cachedSubjectMask(
    await modelViewOf(device, input),
    status,
  );
  const { width, height } = input;
  // The model's grid over the photo, then its edge shaped at full size.
  let mask = subjectPicture(device, grid, input);
  let red = 0;
  if (props.refine > 0) {
    const planes = runPixelPass(
      device,
      REFINE_PLANES,
      input,
      {},
      {
        pictures: { mask },
      },
    );
    closePicture(device, mask);
    mask = guidedPicture(
      device,
      planes,
      refineRadius(width, height, props.refine),
      [REFINE_EPS, REFINE_EPS, REFINE_EPS],
    );
    closePicture(device, planes);
    red = 1;
  }
  mask = then(device, mask, EDGE, { ...edgeSpan(props.edge), red });
  let subject = runPixelPass(device, CUT, input, {}, { pictures: { mask } });
  if (props.defringe > 0) {
    const clean = defringedPicture(device, subject, props.defringe * scale);
    closePicture(device, subject);
    subject = clean;
  }
  const box = props.background === 'blur' ? null : subjectBox(grid);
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
  if (props.background === 'transparent' && !shadow.length) {
    closePicture(device, mask);
    return subject;
  }
  let ground: Picture;
  if (props.background === 'blur') {
    ground = blurredBackground(
      device,
      input,
      mask,
      backgroundBlur(width, height, props.blur),
    );
  } else {
    ground = emptyPicture(
      device,
      width,
      height,
      props.background === 'color' ? rgbaOf(props.color) : undefined,
    );
  }
  closePicture(device, mask);
  ground = withShadow(device, ground, shadow);
  const out = blendPictures(device, ground, subject, 100, 'source-over', true);
  closePicture(device, ground);
  closePicture(device, subject);
  return out;
};
