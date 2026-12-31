import {
  inkProfileOf,
  inkViewProgram,
  separationProgram,
} from '../../../color/separation';
import type { ColorSettings } from '../../../color/settings';
import { WGSL_COLOR_PROGRAM } from '../color-program';
import { mattedPicture } from '../copies';
import { type PixelPass, runPixelPass } from '../pass';
import { closePicture, type Picture } from '../picture';
import { ditheredLevelsOf } from '../readout';

/*
 * Worker only. The press's ink on the GPU engine, in floats: the
 * separation (Photoshop's Mode › CMYK, what a CMYK TIFF and a PDF/X-1a
 * hold) and ink shown (a CMYK file opened into the working space). Each is
 * the color program (`color/separation.ts`) worked out for each pixel from
 * the profiles' own tables, so nothing stands between it and the exact
 * conversion but float rounding: the 8-bit engine reads a 33³ table of
 * results for the separation and 17 tables of 17³ for ink shown. The
 * programs read the profiles point by point (no sampler), so a device
 * without `float32-filterable` (SwiftShader's may lack it) runs them the
 * same. Ink leaves for 8 bits dithered as every 8-bit file does.
 */

/** The working-space color into the press: C, M, Y, K in red, green, blue and alpha. */
const SEPARATE: PixelPass = {
  name: 'separate',
  values: [],
  table: true,
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(color: vec4f) -> vec4f {
  return run_program(color.rgb);
}
`,
};

/** Ink shown in the working space, opaque. */
const SHOW_INK: PixelPass = {
  name: 'show ink',
  values: [],
  table: true,
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(ink: vec4f) -> vec4f {
  return vec4f(run_program4(ink).rgb, 1.0);
}
`,
};

/** Ink shown in the working space, its transparency from another picture's alpha. */
const SHOW_INK_SEEN: PixelPass = {
  name: 'show ink, see-through',
  values: [],
  table: true,
  pictures: ['coverage'],
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(ink: vec4f) -> vec4f {
  return vec4f(run_program4(ink).rgb, textureLoad(coverage, here, 0).a);
}
`,
};

/**
 * The picture's colors as the settings' press prints them: a picture whose
 * four channels are C, M, Y and K (0 none – 1 full), straight from the
 * pixel's color whatever its alpha (which it leaves out: the caller has it
 * in `picture`). Throws for an RGB printer. A new picture.
 */
export function inkPictureOf(
  device: GPUDevice,
  picture: Picture,
  settings?: ColorSettings,
): Picture {
  return runPixelPass(
    device,
    SEPARATE,
    picture,
    {},
    separationProgram(settings),
  );
}

/**
 * The picture as the press's ink in 8-bit levels, as `separatePixels`
 * gives it: four bytes a pixel and its alpha a byte a pixel, dithered at
 * each pixel's place as every 8-bit file is, and the press's profile. With `flat`, laid on white
 * first (a file that keeps nothing see-through: PDF/X-1a), its alpha all
 * opaque.
 */
export async function inkLevelsOf(
  device: GPUDevice,
  picture: Picture,
  settings?: ColorSettings,
  { flat = false }: { flat?: boolean } = {},
): Promise<{ ink: Uint8Array; alpha: Uint8Array; icc: Uint8Array }> {
  const ground = flat ? mattedPicture(device, picture, '#ffffff') : picture;
  try {
    const inkPicture = inkPictureOf(device, ground, settings);
    let ink: Uint8ClampedArray;
    try {
      ink = await ditheredLevelsOf(device, inkPicture);
    } finally {
      closePicture(device, inkPicture);
    }
    const count = picture.width * picture.height;
    const alpha = new Uint8Array(count);
    if (flat) alpha.fill(255);
    else {
      const levels = await ditheredLevelsOf(device, picture);
      for (let p = 0; p < count; p++) alpha[p] = levels[p * 4 + 3];
    }
    return {
      ink: new Uint8Array(ink.buffer, ink.byteOffset, ink.byteLength),
      alpha,
      icc: inkProfileOf(settings),
    };
  } finally {
    if (ground !== picture) closePicture(device, ground);
  }
}

/**
 * Ink (a picture whose four channels are C, M, Y and K) shown in the
 * working space through `icc` when it is a CMYK profile, else the default
 * press, unclipped: a color the press prints past sRGB keeps going. Its
 * alpha is `coverage`'s, or opaque without one. A new picture.
 */
export function shownInkPicture(
  device: GPUDevice,
  ink: Picture,
  coverage: Picture | null,
  icc?: Uint8Array,
): Picture {
  const program = inkViewProgram(icc);
  return coverage
    ? runPixelPass(
        device,
        SHOW_INK_SEEN,
        ink,
        {},
        {
          table: program,
          pictures: { coverage },
        },
      )
    : runPixelPass(device, SHOW_INK, ink, {}, program);
}
