import type { Page } from '@playwright/test';
import {
  expect,
  photo,
  stubCutoutModel,
  stubDenoiseModel,
  stubEraseModel,
  stubUpscaleModel,
  test,
} from '../fixtures';
import { openImage, start } from './agent';

/*
 * G3 (docs/high-bit-pipeline.md): every layer the GPU engine computes gives
 * what the 8-bit engine gives on an 8-bit picture, within a level of 255
 * (the 8-bit engine rounds once per table, the GPU engine not at all), as
 * they show: each color times its alpha, as the 8-bit engine's
 * premultiplied canvas holds it (where little shows it holds no straight
 * color). A layer joins this test by having a GPU renderer.
 */

type Parity = {
  kind?: string;
  max?: number;
  mean?: number;
  over?: number;
  error?: string;
  /** Both engines failed alike: nothing was compared. */
  untested?: string;
  /** The same as a preview: half the size at scale 0.5. */
  half?: { max: number; mean: number; over: number };
};

/**
 * Layers the bench can't give what they need, so both engines fail alike
 * and nothing is compared: why. Every other layer must compare.
 */
const UNTESTED: Record<string, string> = {};

/**
 * Layers whose 8-bit result is wrong, so the GPU one differs from it on
 * purpose: why, with the evidence, in docs/high-bit-pipeline.md §7 ("옛
 * 엔진이 틀린 곳", "where the old engine is wrong"). They are measured
 * against their own formulas worked out in floats instead (the test below).
 */
const OLD_IS_WRONG: Record<string, string> = {
  adjust: 'clips each channel to a byte before saturation and vibrance',
  'apply-image': "stretches another photo by the canvas's own smoothing",
  bitmap: "places moved pixels by the canvas's own smoothing, not bicubic",
  blur: 'blurs a shrunk copy for large sizes, rounds each pass, straight alpha',
  clone: 'rounds what it copies and paints to bytes at each canvas, 1.4 levels',
  collage: "scales each photo by the canvas's own smoothing, not bicubic",
  'content-aware-scale':
    "stretches the carved picture by the canvas's smoothing",
  colorize: 'clips the colors it moves past sRGB to bytes',
  cutout:
    "rounds the model's grid to bytes and stretches it by the canvas's smoothing; blurs the shadow by a shrunk copy",
  denoise:
    'rounds each tile to bytes, then their overlaps again, up to 2 levels',
  decontaminate:
    'rounds its mask to bytes: a pixel at the edge’s last half level is recolored fully or not at all by that rounding',
  displace:
    'rounds and clips its smoothed, stretched map to bytes; a level moves 2.6 px',
  duotone: 'floors luma that lands just under a whole level',
  filter: 'truncates its matrix to a byte and clips before the tones and mix',
  framing: 'draws the photo a fraction of a pixel over, smoothed by the canvas',
  grain: 'enlarges its noise by the canvas, not bilinear between grains',
  halftone: 'sizes dots by a scaled copy, not the mean of their cells',
  harmonize: 'clips the matched colors to bytes before its sliders',
  heal: 'clips the healed patch to bytes before painting it through the brush',
  hue: "clips a saturation pushed past HSL's 1 to bytes",
  image: "places the photo by the canvas's own smoothing, not bicubic",
  inpaint:
    "fills on bytes; sizes Remove's 512 px square by the canvas's smoothing, not bicubic",
  'lens-correction': 'judges fringes on bytes, cut hard at 8 levels',
  match: "counts colors on a copy the canvas's smoothing samples",
  paint:
    "lays brush strokes on bytes, and holds a soft stroke's blurred color premultiplied in them",
  panorama: "sizes shots of another height by the canvas's smoothing",
  patch: 'heals clipped to bytes, feathers by the 8-bit blur, fills on bytes',
  pixelate: 'takes a block from a scaled copy, not the mean of what it covers',
  'point-color': 'reads a 33³ table of its move, clipped and rounded to bytes',
  presence: 'rounds and clips the dehazed picture before texture and clarity',
  resize: "scales by the canvas's own smoothing; rounds before keeping details",
  sharpen: 'sharpens from a blur of a shrunk copy past 4 px, rounded to bytes',
  sketch: 'dodges by a byte-rounded gray and a blur of a shrunk copy',
  stack: "sizes shots of another size by the canvas's own smoothing",
  tone: 'judges areas on a 256 px copy, gains rounded to 256 levels',
  transform: "tilts by the canvas's own smoothing, not bicubic",
  upscale:
    "rounds the model's tiles to bytes; a preview by the canvas's smoothing, not bicubic",
};

/**
 * The stand-ins for the models the model layers run (no CDN): the subject
 * is the picture's left half, Remove fills with the mean color round the
 * hole, the upscaler copies each pixel, the denoiser takes a 5×5 mean.
 * Both engines run the same one, so what is round the model is compared.
 */
async function startWithModels(page: Page) {
  await stubCutoutModel(page);
  await stubEraseModel(page);
  await stubUpscaleModel(page);
  await stubDenoiseModel(page);
  await start(page);
  // The window hands the model worker its kept models once a photo is
  // open, as a model layer always has one.
  await openImage(page, photo('models.png', 64, 64));
}

type Hook = {
  __photoE2E: {
    layerKinds(): string[];
    parity(kind: string, width: number, height: number): Promise<Parity>;
    parityPart(
      part: string,
      width: number,
      height: number,
    ): Promise<Record<string, number>>;
  };
};

test('the GPU engine matches the 8-bit engine, layer by layer (G3)', async ({
  page,
}) => {
  // Each layer twice: at full size and as a preview, the model layers
  // over their stand-ins.
  test.setTimeout(360_000);
  await startWithModels(page);
  const results = await page.evaluate(async () => {
    const hook = (window as unknown as Hook).__photoE2E;
    const out: Record<string, Parity> = {};
    for (const kind of hook.layerKinds()) {
      out[kind] = await hook
        .parity(kind, 1536, 1024)
        .catch((error: unknown) => ({ error: String(error) }));
    }
    return out;
  });
  const ported = Object.entries(results).filter(
    ([, result]) => !result.error?.includes('no GPU renderer'),
  );
  expect(ported.length).toBeGreaterThan(0);
  console.log(
    JSON.stringify(
      ported.map(([kind, result]) => [
        kind,
        result.max,
        result.mean,
        result.over,
        result.half?.max,
        result.error ?? result.untested,
      ]),
    ),
  );
  for (const [kind, result] of ported) {
    expect.soft(result.error, kind).toBeUndefined();
    // Both failing alike is not a match (RT-105).
    if (!UNTESTED[kind]) expect.soft(result.untested, kind).toBeUndefined();
    if (OLD_IS_WRONG[kind]) continue;
    expect.soft(result.max, kind).toBeLessThanOrEqual(1);
    // A preview (scale 0.5) matches too.
    expect.soft(result.half?.max, `${kind} at half`).toBeLessThanOrEqual(1);
  }
});

test('the GPU engine blends layers as the 8-bit engine does (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('blend', 512, 384),
  );
  // Every mode of Photoshop's 27, at full and part opacity, masked or
  // not, overlay or not: against the exact result in floats (`exact …`)
  // and the same on inputs past 0–1 (`exact bright …`); the canvas's 16
  // against the 8-bit engine too (it refuses the other 11, RT-135); for
  // Hue, Saturation, Color and Luminosity the 8-bit result against the
  // exact one by the 8-bit rule too (`8-bit rule …`); and Dissolve on a
  // preview at half size against the full-size pattern made smaller
  // (`exact dissolve … at half`).
  expect(Object.keys(apart)).toHaveLength(27 * 8 * 2 + 16 * 8 + 4 * 8 + 2);
  for (const [blend, levels] of Object.entries(apart)) {
    if (blend.startsWith('exact ')) {
      expect.soft(levels, blend).toBeLessThanOrEqual(255 / 4096);
      continue;
    }
    // Hue, Saturation, Color and Luminosity keep a result past 1 that the
    // 8-bit engine clips toward the color's luminosity (Photoshop's 32
    // bits against its 8 and 16; the user's decision, 2026-10-23, RT-121,
    // docs/high-bit-pipeline.md §7). There the 8-bit engine is held to
    // the exact result by its own rule, and the GPU to the exact one by
    // the float rule above; the two rules differ only by that clip.
    if (/^(hue|saturation|color|luminosity) /.test(blend)) continue;
    // Through a mask the 8-bit engine rounds three times (up to 2.6
    // levels where little shows); there the exact result is the measure.
    expect
      .soft(levels, blend)
      .toBeLessThanOrEqual(blend.includes(' masked') ? 3 : 1);
  }
});

test('the GPU engine blurs as exactly as floats allow (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('blur', 1536, 1024),
  );
  // Against the exact three box blurs on premultiplied color. The 8-bit
  // blur rounds each pass, shrinks a copy for large sizes and blurs a
  // see-through edge's hidden color in (docs/high-bit-pipeline.md §7),
  // so its numbers are only reported.
  console.log(JSON.stringify(apart));
  for (const [blur, levels] of Object.entries(apart)) {
    if (!blur.startsWith('gpu ')) continue;
    expect.soft(levels, blur).toBeLessThanOrEqual(255 / 4096);
  }
});

test('layers the 8-bit engine gets wrong match their formulas in floats (G3)', async ({
  page,
}) => {
  // Each case twice: at full size and as a preview, the model layers over
  // their stand-ins.
  test.setTimeout(360_000);
  await startWithModels(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('exact-layers', 768, 512),
  );
  console.log(JSON.stringify(apart));
  // Every exempted layer has its exact check, in more than one setting,
  // and again as a preview (`… at half`: half the size at scale 0.5,
  // held below as the full size is; RT-105).
  for (const kind of Object.keys(OLD_IS_WRONG)) {
    const keys = Object.keys(apart);
    expect(
      keys.filter((key) => new RegExp(`^${kind} \\d+$`).test(key)).length,
      kind,
    ).toBeGreaterThan(1);
    expect(
      keys.filter((key) => new RegExp(`^${kind} \\d+ at half$`).test(key))
        .length,
      `${kind} at half`,
    ).toBeGreaterThan(1);
  }
  // So does every layer checked exactly (RT-105): liquify, puppet,
  // perspective warp … with real strokes, pins and planes.
  const settings = new Map<string, number>();
  for (const key of Object.keys(apart)) {
    const kind = key.match(/^(?!8-bit )(.+) \d+$/)?.[1];
    if (kind) settings.set(kind, (settings.get(kind) ?? 0) + 1);
  }
  for (const [kind, count] of settings) {
    expect.soft(count, kind).toBeGreaterThan(1);
  }
  // Each branch the GPU takes has its exact case (RT-104): Fill and crop
  // and Fit with padding, Upright measured, corners filled, a collage and
  // a Displace of two photos.
  expect.soft(settings.get('resize') ?? 0).toBeGreaterThanOrEqual(10);
  expect.soft(settings.get('lens-correction') ?? 0).toBeGreaterThanOrEqual(7);
  expect.soft(settings.get('transform') ?? 0).toBeGreaterThanOrEqual(6);
  expect.soft(settings.get('collage') ?? 0).toBeGreaterThanOrEqual(4);
  expect.soft(settings.get('displace') ?? 0).toBeGreaterThanOrEqual(4);
  // Displace's map on its own (a level of it moves a pixel 2.6 px).
  expect.soft(settings.get('displace map') ?? 0).toBeGreaterThanOrEqual(4);
  // Canvas Size and Trim on their own (RT-105).
  expect.soft(settings.get('canvas') ?? 0).toBeGreaterThanOrEqual(3);
  expect.soft(settings.get('trim') ?? 0).toBeGreaterThanOrEqual(3);
  // Trim after a Resize finds the same box on floats (RT-106).
  expect(apart['trim after resize']).toBeDefined();
  expect(apart['trim after resize, one side']).toBeDefined();
  // The 8-bit results (`8-bit …`) are only reported: how far off they are.
  for (const [layer, levels] of Object.entries(apart)) {
    if (layer.startsWith('8-bit ')) continue;
    expect.soft(levels, layer).toBeLessThanOrEqual(255 / 4096);
  }
});

/** Every tone and color layer the GPU engine computes (docs/high-bit-pipeline.md §5). */
const TONE_LAYERS = [
  'adjust',
  'balance',
  'black-white',
  'calibration',
  'channel-mixer',
  'color-balance',
  'color-grading',
  'colorize',
  'convert-profile',
  'curve',
  'duotone',
  'equalize',
  'exposure',
  'filter',
  'gradient-map',
  'hdr-toning',
  'hue',
  'levels',
  'lut',
  'mixer',
  'photo-filter',
  'point-color',
  'posterize',
  'presence',
  'selective-color',
  'threshold',
  'tone',
  'vignette',
];

test('tone and color layers keep light past white and colors past sRGB (G2)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('bright-tones', 512, 384),
  );
  // Each layer in a few settings on a picture with light past white,
  // shadows below black and colors past sRGB (HSL's ends exactly too):
  // nothing NaN or infinite; a setting that raises every value never
  // brings light past white down; a setting that keeps each pixel's
  // channels in order never turns a hue toward its complement; and where
  // the engine has the layer's float math on the CPU (the Vitest tests'),
  // the GPU within 1/4096 of it (RT-127, RT-128, RT-132, RT-136, RT-137,
  // RT-138).
  console.log(JSON.stringify(apart));
  const keys = Object.keys(apart);
  for (const kind of TONE_LAYERS) {
    expect
      .soft(keys.filter((key) => key.startsWith(`${kind} `)).length, kind)
      .toBeGreaterThan(0);
  }
  for (const kind of [
    'adjust',
    'calibration',
    'equalize',
    'hue',
    'levels',
    'point-color',
    'selective-color',
    'tone',
  ]) {
    expect
      .soft(
        keys.filter((key) => key.startsWith(`exact bright ${kind} `)).length,
        kind,
      )
      .toBeGreaterThan(1);
  }
  expect(
    keys.filter((key) => key.endsWith(' darkened')).length,
  ).toBeGreaterThan(8);
  for (const [what, value] of Object.entries(apart)) {
    if (what.endsWith(' nonfinite') || what.endsWith(' flipped')) {
      expect.soft(value, what).toBe(0);
    } else if (what.endsWith(' darkened')) {
      expect.soft(value, what).toBeLessThanOrEqual(1e-4);
    } else if (what.startsWith('exact bright ')) {
      expect.soft(value, what).toBeLessThanOrEqual(255 / 4096);
    }
  }
});

/**
 * Drawing cases the 8-bit engine draws otherwise (docs/high-bit-pipeline.md
 * §7), held only to the exact drawing; their 8-bit numbers are reported.
 */
const DRAWN_OTHERWISE: Record<string, string> = {
  'text shadow':
    "the canvas's own shadow blur, cast under each call, so a later line's falls on earlier letters",
  'text warped arc':
    'bends the text through 8-bit premultiplied halves, rounding as it goes',
  'paint mixer brush':
    'rounds each dab to bytes, and the next dab picks up the rounding',
  // Chrome's canvas dithers a gradient (a level's noise, a row against
  // the next): the GPU paints it smooth, as worked out.
  'shape linear gradient': 'dithers the gradient',
  'shape radial gradient, focus, stops': 'dithers the gradient',
  'shape gradient, see-through stop': 'dithers the gradient, its alpha too',
  'shape gradient outline':
    'dithers the gradient, on a canvas of its own laid on again in bytes',
  'text gradient and moved multiply outline':
    'dithers the gradient; the outline on a canvas of its own, laid on at 70 % in bytes',
  // Where something is see-through, the 8-bit engine's canvases hold its
  // color premultiplied in bytes, rounded again as each is laid on.
  'shape line':
    "rounds an edge pixel's premultiplied color and its alpha each from the coverage, then again laid on",
  'shape rounded, dashed outside':
    'draws the outline outside on a canvas of its own, laid on the layer, then the picture: three roundings',
  'shape appearance: moved multiply outline, fill behind':
    'lays each entry from a canvas of its own in bytes, at its opacity and blend',
  'text two lines, outlined, box behind':
    'holds the half see-through box premultiplied in bytes under the letters',
  'paint plain lines, soft, a dot, see-through, erasing':
    "blurs each soft line's color premultiplied in bytes, its alpha cut down, and erases in bytes",
  'paint round brush, jittered': 'lays the strokes on bytes (`layStroke`)',
  'paint brush blends and eraser': 'lays the strokes on bytes (`layStroke`)',
  'paint sampled tip, hard edged': 'lays the strokes on bytes (`layStroke`)',
  'paint textured, noisy, dual tip, wet edges':
    'lays the strokes on bytes (`layStroke`)',
  'paint radial symmetry': 'lays the strokes on bytes (`layStroke`)',
  // Chrome's GPU canvas draws an edge pixel by its samples; its CPU canvas
  // and the GPU engine read the paint at the pixel's middle.
  'shape pattern':
    "reads the pattern where an edge pixel's covered samples are, not at its middle",
  'path leaf outlined, flipped, turned':
    "rasterises the outline's sharp tip by the canvas's size: one pixel 1.0 covered, the coverage canvas 0.75, the true area 0.63",
  // The 8-bit engine works a freeform gradient out in bytes on a grid at
  // most 256 px a side and stretches it; the GPU works it out at every
  // pixel in floats (`freeformAt`).
  'shape freeform, few points, turned':
    "works the field out in bytes on a 256 × 175 grid (0.99 levels read between its cells), stretched by the canvas's smoothing and laid on from bytes",
  'shape freeform lines, slanted':
    "works the field out in bytes on a 256 × 175 grid (0.97 levels read between its cells), stretched by the canvas's smoothing and laid on from bytes",
  'shape freeform see-through':
    "works the field out in bytes on a 256 × 192 grid, its see-through colors premultiplied (0.9 levels read between its cells), stretched by the canvas's smoothing",
  'shape freeform, 300 close points':
    'loses what lies between points about 9 px apart: a 256 grid cell is 1.8 px of the box, and the field read between cells is 134.6 levels off on 11 % of it',
};

test('the GPU engine draws shapes, paths, text and brush strokes as the 8-bit engine does (G3)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('drawing', 512, 384),
  );
  // Each case's coverage rasterised as the canvas draws it, its paint
  // (colors, drawn gradients, patterns) and laying on in floats
  // (docs/high-bit-pipeline.md P5): against the same coverage laid on
  // exactly in floats (`gpu …`), and against the 8-bit engine, as they
  // show (`8-bit …`), which rounds once where it paints.
  console.log(JSON.stringify(apart));
  const cases = Object.keys(apart).filter((key) => key.startsWith('8-bit '));
  expect(cases.length).toBeGreaterThan(33);
  for (const name of Object.keys(DRAWN_OTHERWISE)) {
    expect(apart[`gpu ${name}`], name).toBeDefined();
  }
  for (const [drawn, levels] of Object.entries(apart)) {
    if (drawn.startsWith('gpu ')) {
      expect.soft(levels, drawn).toBeLessThanOrEqual(255 / 4096);
    } else if (!DRAWN_OTHERWISE[drawn.slice('8-bit '.length)]) {
      expect.soft(levels, drawn).toBeLessThanOrEqual(1);
    }
  }
});

test('the GPU engine draws layer styles as exactly as floats allow (G3)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('style', 512, 384),
  );
  // Each effect alone and a few together, on a see-through shape over a
  // photo. Against the exact result (the same steps in floats on the
  // CPU); the 8-bit engine rounds each step of its masks and every canvas
  // it draws on, so its numbers are only reported, except where it rounds
  // once (a solid overlay), where the GPU is within a level of it.
  console.log(JSON.stringify(apart));
  const gpu = Object.keys(apart).filter((key) => key.startsWith('gpu '));
  expect(gpu.length).toBeGreaterThan(30);
  for (const [style, levels] of Object.entries(apart)) {
    if (style.startsWith('gpu to 8-bit ')) {
      expect.soft(levels, style).toBeLessThanOrEqual(1);
    } else if (style.startsWith('gpu ')) {
      expect.soft(levels, style).toBeLessThanOrEqual(255 / 4096);
    }
  }
});

test('the GPU engine places pictures as exactly as floats allow (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('placement', 512, 384),
  );
  // Seven placements (moved, enlarged, shrunk, slanted, perspective, warp)
  // and two parts, on an opaque photo and a see-through layer, against the
  // same mesh drawn in floats, as they show. The 8-bit side draws with the
  // canvas's own smoothing and shrinks a large picture before bending it,
  // so its numbers are only reported.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(9 * 2 * 2);
  for (const [placed, levels] of Object.entries(apart)) {
    if (!placed.startsWith('gpu ')) continue;
    expect.soft(levels, placed).toBeLessThanOrEqual(255 / 4096);
  }
});

test('the GPU engine fades and knocks out pictures exactly (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('mix', 512, 384),
  );
  // A picture faded into another at two opacities, through a mask and
  // not, and a knockout cut to its ground and to clear, against the exact
  // result as they show. The 8-bit side rounds each canvas step (up to a
  // few levels where little shows), so its numbers are only reported.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(6 * 2);
  for (const [mixed, levels] of Object.entries(apart)) {
    if (!mixed.startsWith('gpu ')) continue;
    expect.soft(levels, mixed).toBeLessThanOrEqual(255 / 4096);
  }
});

test('the GPU engine makes masks as exactly as floats allow (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('mask', 512, 384),
  );
  // Linear gradients, canvas-drawn shapes with their soft edge and
  // inverted, a clipping layer's shape and brightness and a stretched
  // pixel mask, by their alpha; and a layer kept inside a mask, as it
  // shows. Against the exact mask in floats. The 8-bit side rounds its
  // gradient and brightness and blurs a smaller copy for wide edges, so
  // only its sharp inverted shape, exact on both sides, is held to a level.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(13 * 2 + 2);
  for (const [mask, levels] of Object.entries(apart)) {
    if (mask === '8-bit rect sharp inverted') {
      expect.soft(levels, mask).toBeLessThanOrEqual(1);
    }
    if (!mask.startsWith('gpu ')) continue;
    expect.soft(levels, mask).toBeLessThanOrEqual(255 / 4096);
  }
});

test('the GPU engine works out Blend If unrounded (G3)', async ({ page }) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('blend-if', 512, 384),
  );
  // Seven ranges (one cut hard at whole levels, one with only the black
  // end moved, two fading to white or from black) on an opaque layer over
  // itself and a see-through one over a photo, through a mask and not,
  // against the exact weights; and the see-through ones again past 0–255,
  // where an end with both points at the far end is open and a split one
  // fades on past it, never jumping (`gpu … bright`, RT-122). The 8-bit side rounds each weight and
  // reads a see-through layer back from a canvas; on the opaque layer it
  // rounds once, so there it is held to a level.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(7 * (3 * 2 + 2));
  expect(apart['gpu gray under black bright']).toBeDefined();
  expect(apart['gpu gray self fades to white bright']).toBeDefined();
  expect(apart['gpu gray under fades from black bright']).toBeDefined();
  for (const [blendIf, levels] of Object.entries(apart)) {
    if (blendIf.startsWith('8-bit ') && blendIf.endsWith(' opaque')) {
      expect.soft(levels, blendIf).toBeLessThanOrEqual(1);
    }
    if (!blendIf.startsWith('gpu ')) continue;
    expect.soft(levels, blendIf).toBeLessThanOrEqual(255 / 4096);
  }
});

test('the GPU engine decontaminates colors as exactly as floats allow (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart(
      'decontaminate',
      512,
      384,
    ),
  );
  // An opaque photo and a see-through layer through a soft ellipse, in
  // full and part way, against the same steps on unrounded levels, as
  // they show. The 8-bit side rounds once on the opaque photo, so there
  // it is held to a level; on the see-through layer it reads colors back
  // from a canvas, so it is only reported.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(2 * 2 * 2);
  for (const [cleaned, levels] of Object.entries(apart)) {
    if (cleaned.startsWith('8-bit ') && cleaned.endsWith(' opaque')) {
      expect.soft(levels, cleaned).toBeLessThanOrEqual(1);
    }
    if (!cleaned.startsWith('gpu ')) continue;
    expect.soft(levels, cleaned).toBeLessThanOrEqual(255 / 4096);
  }
});

test('the GPU engine proofs and warns of the gamut as the profiles do (G3)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('color-view', 512, 384),
  );
  // Random colors through the proof and the gamut warning, each worked
  // out per pixel from the profiles (the user, 2026-10-23), against the
  // exact transforms: the proof within a level everywhere and far less
  // almost everywhere, the warning crisp at the limit.
  console.log(JSON.stringify(apart));
  for (const [what, value] of Object.entries(apart)) {
    if (what.startsWith('proof max')) {
      expect.soft(value, what).toBeLessThanOrEqual(1);
    } else if (what.startsWith('proof p99')) {
      expect.soft(value, what).toBeLessThanOrEqual(0.05);
    } else if (what.startsWith('gamut wrong')) {
      expect.soft(value, what).toBe(0);
    }
  }
});

test('the GPU engine makes the preview, the thumbnail and a measured part exactly (P1)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('copies', 512, 384),
  );
  // A 24 MP photo's preview ratio, the thumbnail (and over a matte) and
  // the part an agent measures (its own pixels, and fit to a side), on an
  // opaque photo and a see-through layer; a real preview of a photo past
  // 2560 px; and a part past white measured as it is. Against the exact
  // mean of what each pixel covers, worked out in floats, as they show.
  // The 8-bit side draws with the canvas's own smoothing: only reported.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(9 * 2 + 2 + 3);
  for (const [copy, levels] of Object.entries(apart)) {
    if (!copy.startsWith('gpu ')) continue;
    expect.soft(levels, copy).toBeLessThanOrEqual(255 / 4096);
  }
  expect.soft(apart['brightest measured']).toBeGreaterThan(1);
  expect.soft(apart['darkest measured']).toBeLessThan(0);
});

test('the GPU engine clears a board’s empty picture from the pool (P1)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('empty', 512, 384),
  );
  // A texture another picture of the size let go, cleared whole, and one
  // color past 0–1, exactly; the 8-bit blank canvas for comparison.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(4);
  expect.soft(apart['from the pool']).toBe(1);
  expect.soft(apart['gpu clear']).toBeLessThanOrEqual(255 / 4096);
  expect.soft(apart['gpu color']).toBeLessThanOrEqual(255 / 4096);
  expect.soft(apart['8-bit clear']).toBe(0);
});

test('the GPU engine draws the screen’s frame without reading it back (P1)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('frame', 512, 384),
  );
  // The frame as its bitmap holds it (premultiplied), whole, fit to a
  // side and past white, on an opaque photo and a see-through layer,
  // against the picture clipped for an SDR screen: dithered to 8 bits, so
  // within a level. An opaque frame has the 8-bit file's bytes. The 8-bit
  // engine's frame at a side (the canvas's smoothing) is only reported.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(5 * 2 + 1);
  for (const [frame, levels] of Object.entries(apart)) {
    if (frame.startsWith('frame size')) expect.soft(levels, frame).toBe(1);
    if (!frame.startsWith('gpu ')) continue;
    expect.soft(levels, frame).toBeLessThanOrEqual(1);
  }
});

test('the GPU engine reads pictures back dithered, unbanded and at 16 bits (P1)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('readout', 512, 384),
  );
  // Dithered to 8 bits on the GPU, on an opaque photo, a see-through layer
  // and both past white: exactly dither8's bytes, under a level from the
  // exact value, a part read alone the bytes it has in the whole. An 8-bit
  // picture (every level at every threshold, as floats and as a bitmap)
  // keeps exactly its bytes (RT-146), so does the opaque photo (an 8-bit
  // bitmap). Rounding is half a level off. A 16-bit sky-like ramp rounded
  // bands (a 64 px average strays 0.4 of a level); dithered it doesn't.
  // Every 16-bit level reads back as itself.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(7 * 4 + 2 + 6 + 1);
  for (const [read, value] of Object.entries(apart)) {
    if (
      read.startsWith('gpu dither part') ||
      read.startsWith('bytes off') ||
      read === 'gpu dither exact opaque' ||
      /^gpu dither (opaque|see-through|past white)/.test(read)
    ) {
      expect.soft(value, read).toBe(0);
    } else if (read.startsWith('gpu dither')) {
      expect.soft(value, read).toBeLessThanOrEqual(1);
    } else if (read.startsWith('8-bit rounded exact')) {
      expect.soft(value, read).toBeLessThanOrEqual(0.5);
    }
  }
  expect.soft(apart['banding rounded worst mean 64']).toBeGreaterThan(0.35);
  expect.soft(apart['banding dithered worst mean 64']).toBeLessThan(0.05);
  expect.soft(apart['16-bit levels off']).toBe(0);
});

test('the GPU engine puts one picture with another as floats allow (G2, G3)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('composite', 512, 384),
  );
  // Apply Image, Match Color, Harmonize, Match Grain and Match Focus, on
  // the photo or a cut-out of it over a background, against the 8-bit
  // step as they show (their exact checks are in `exact-layers`): held to
  // a level where the old engine is right, only reported where it is
  // wrong (`OLD_IS_WRONG`). The color layers again on a picture past 0–1
  // (`bench-bright.ts`'s): no NaN, and the GPU against the same formula
  // in floats, leaving out the few colors a float engine's own rounding
  // moves past half the gate (`… unsteady`, far past sRGB, where Oklab's
  // cube root is steep).
  console.log(JSON.stringify(apart));
  for (const kind of [
    'apply-image',
    'match',
    'harmonize',
    'match-grain',
    'match-focus',
  ]) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^8-bit ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(1);
  }
  for (const kind of ['apply-image', 'match', 'harmonize']) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^exact bright ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(1);
  }
  for (const [what, value] of Object.entries(apart)) {
    const kind = what.match(/^8-bit (.+) \d+$/)?.[1];
    if (kind) {
      if (!OLD_IS_WRONG[kind]) expect.soft(value, what).toBeLessThanOrEqual(1);
    } else if (what.endsWith(' nonfinite')) {
      expect.soft(value, what).toBe(0);
    } else if (what.endsWith(' unsteady')) {
      expect.soft(value, what).toBeLessThanOrEqual(0.001);
    } else if (what.startsWith('exact bright ')) {
      expect.soft(value, what).toBeLessThanOrEqual(255 / 4096);
    }
  }
});

test('the GPU engine retouches with real strokes and areas (G3)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('retouch', 512, 384),
  );
  // The clone stamp, the healing brush and Patch, shifted, along a plane,
  // through the Clone Source transform, spot healing, strokes taken back,
  // a cut-out sampling what is under it, moved and copied areas. Each is
  // held to its strokes worked out in floats in `exact-layers`; the 8-bit
  // results are only reported (`OLD_IS_WRONG`), never NaN, and every case
  // changes the picture.
  console.log(JSON.stringify(apart));
  for (const kind of ['clone', 'heal', 'patch']) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^8-bit ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(2);
  }
  for (const [what, value] of Object.entries(apart)) {
    if (what.startsWith('changed ')) {
      expect.soft(value, what).toBeGreaterThan(0);
    } else {
      expect.soft(Number.isNaN(value), what).toBe(false);
    }
  }
});

test('the GPU engine merges shots as the 8-bit engine does (G2, G3)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('merge', 512, 384),
  );
  // Merge photos (HDR, focus, median, mean, lighten) and Panorama (blended,
  // cut sharp and cropped, boundary warp, filled edges), this photo with
  // another shot of it. Shots of the same size are held to a level of the
  // 8-bit step; a smaller shot the 8-bit engine sizes by the canvas's own
  // smoothing, not bicubic, so there it is only reported (`8-bit sized …`,
  // `OLD_IS_WRONG`; its exact check is in `exact-layers`). The shots past
  // 0–1 again: no NaN, light past white kept, and the GPU against the same
  // solvers in floats. Each panorama made in tiles of 128 px (as one past
  // the GPU's side is), its shots sized in tiles where they pass it: the
  // same pixels as made whole, no tile past 128. Each made again past a
  // budget far too small for it, a band at a time through a scratch
  // (RT-154): the same float bits as made in memory (`spilled …` 0); a
  // panorama whose edges are filled fills tile by tile there, so it is
  // only reported (`spilled fill …`), never NaN.
  console.log(JSON.stringify(apart));
  expect(
    Object.keys(apart).filter((key) => /^tiled panorama \d+$/.test(key)).length,
  ).toBeGreaterThan(2);
  for (const kind of ['stack', 'panorama']) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^spilled ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(2);
  }
  for (const kind of ['stack', 'panorama']) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^8-bit ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(2);
  }
  for (const [what, value] of Object.entries(apart)) {
    if (what.startsWith('spilled fill ')) {
      expect.soft(Number.isNaN(value), what).toBe(false);
    } else if (what.startsWith('spilled ')) {
      expect.soft(value, what).toBe(0);
    } else if (what.startsWith('tiled ') && what.endsWith(' side')) {
      expect.soft(value, what).toBeLessThanOrEqual(128);
    } else if (what.startsWith('tiled ')) {
      expect.soft(value, what).toBe(0);
    } else if (what.startsWith('8-bit sized ')) {
      expect.soft(Number.isNaN(value), what).toBe(false);
    } else if (what.startsWith('8-bit ')) {
      expect.soft(value, what).toBeLessThanOrEqual(1);
    } else if (what.endsWith(' nonfinite')) {
      expect.soft(value, what).toBe(0);
    } else if (what.endsWith(' most')) {
      expect.soft(value, what).toBeGreaterThan(255);
    } else if (what.startsWith('exact bright ')) {
      expect.soft(value, what).toBeLessThanOrEqual(255 / 4096);
    }
  }
});

test('the GPU engine runs the model layers round the same models (G2, G3)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await startWithModels(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('models', 512, 384),
  );
  // Cutout, center subject, upscale, reduce noise, Content-Aware Fill and
  // Remove, Decontaminate Colors, Matting, face and body, each in several
  // settings. Each is held to the same steps worked out in floats round
  // what the model gave in `exact-layers`; against the 8-bit step to a
  // level, but where the 8-bit engine is wrong (`OLD_IS_WRONG`), where it
  // is only reported. On the picture past 0–1: no NaN, and the light past
  // white kept. Every case changes the picture.
  console.log(JSON.stringify(apart));
  const kinds = [
    'cutout',
    'framing',
    'upscale',
    'denoise',
    'inpaint',
    'decontaminate',
    'matting',
    'face',
    'body',
  ];
  for (const kind of kinds) {
    expect(
      Object.keys(apart).filter((key) =>
        new RegExp(`^8-bit ${kind} \\d+$`).test(key),
      ).length,
      kind,
    ).toBeGreaterThan(1);
  }
  for (const [what, value] of Object.entries(apart)) {
    if (what.startsWith('changed ')) {
      expect.soft(value, what).toBeGreaterThan(0);
    } else if (what.startsWith('8-bit ')) {
      const kind = what.slice('8-bit '.length).replace(/ \d+$/, '');
      if (OLD_IS_WRONG[kind]) {
        expect.soft(Number.isNaN(value), what).toBe(false);
      } else {
        expect.soft(value, what).toBeLessThanOrEqual(1);
      }
    } else if (what.endsWith(' nonfinite')) {
      expect.soft(value, what).toBe(0);
    } else if (what.endsWith(' most')) {
      expect.soft(value, what).toBeGreaterThan(255);
    }
  }
});
