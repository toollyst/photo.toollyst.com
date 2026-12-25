import { keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import {
  photo,
  stubCutoutModel,
  stubDenoiseModel,
  stubDepthModel,
  stubEraseModel,
  stubUpscaleModel,
  test,
} from '../fixtures';
import { openImage, start } from './agent';

/*
 * What the GPU engine's release gates share (docs/high-bit-pipeline.md §4):
 * the layers and drawing cases where the 8-bit engine is wrong (so the
 * exact float result is their reference, never the 8-bit one), the model
 * stand-ins, the render worker's gate hooks (`bench-gates.ts`), and time
 * that grows on a slower adapter (SwiftShader).
 */

/** Runs a release gate's hook in the render worker (`bench-gates.ts`); what it gives back. */
export function gate<T>(page: Page, name: string, input: unknown = null) {
  return page.evaluate(
    ({ name, input }) =>
      (
        window as unknown as {
          __photoE2E: { gate(name: string, input: unknown): Promise<unknown> };
        }
      ).__photoE2E.gate(name, input),
    { name, input },
  ) as Promise<T>;
}

/**
 * A test's time on this project's adapter: as given on the Mac's GPU, that
 * many times more on SwiftShader, which computes on the CPU (the project's
 * `gpuSlowdown`).
 */
export function gpuTimeout(ms: number) {
  const slowdown = Number(test.info().project.metadata?.gpuSlowdown ?? 1);
  test.setTimeout(ms * slowdown);
}

/**
 * Layers whose 8-bit result is wrong, so the GPU one differs from it on
 * purpose: why, with the evidence, in docs/high-bit-pipeline.md §7 ("옛
 * 엔진이 틀린 곳", "where the old engine is wrong"). They are measured
 * against their own formulas worked out in floats instead (`exact-layers`
 * in gpu-parity.spec.ts), and have no golden.
 */
export const OLD_IS_WRONG: Record<string, string> = {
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
  dimension:
    "draws its arrowheads' tips and its words' outlines on one canvas the picture's size, which Chrome's GPU canvas draws by its samples at that size",
  displace:
    'rounds and clips its smoothed, stretched map to bytes; a level moves 2.6 px',
  duotone: 'floors luma that lands just under a whole level',
  filter: 'truncates its matrix to a byte and clips before the tones and mix',
  framing: 'draws the photo a fraction of a pixel over, smoothed by the canvas',
  gallery:
    "rounds each stage to bytes (the oil paint, each blur pass, the edges, a smear, a displacement map): Dry Brush's rounded paint crosses a posterize step, 32 levels",
  grain: 'enlarges its noise by the canvas, not bilinear between grains',
  graph:
    "draws its bars, lines and words' outlines on one canvas the picture's size, which Chrome's GPU canvas draws by its samples at that size; and rounds each colored mark's edge to premultiplied bytes as it lays it, then the canvas again (2.3 levels drawn on the CPU)",
  halftone: 'sizes dots by a scaled copy, not the mean of their cells',
  harmonize: 'clips the matched colors to bytes before its sliders',
  heal: 'clips the healed patch to bytes before painting it through the brush',
  hue: "clips a saturation pushed past HSL's 1 to bytes",
  image: "places the photo by the canvas's own smoothing, not bicubic",
  inpaint:
    "fills texture by the sequential fill on bytes, where the GPU fills by the parallel one (another fill, as good: `retouch/patch-match-parallel.ts`); sizes Remove's 512 px square by the canvas's smoothing, not bicubic",
  instance: "places the copy by the canvas's own smoothing, not bicubic",
  'lens-correction': 'judges fringes on bytes, cut hard at 8 levels',
  match: "counts colors on a copy the canvas's smoothing samples",
  paint:
    "lays brush strokes on bytes, and holds a soft stroke's blurred color premultiplied in them",
  panorama: "sizes shots of another height by the canvas's smoothing",
  patch:
    'heals clipped to bytes, feathers by the 8-bit blur, fills where it was moved from by the sequential fill on bytes, where the GPU fills by the parallel one (another fill, as good)',
  pixelate: 'takes a block from a scaled copy, not the mean of what it covers',
  'point-color': 'reads a 33³ table of its move, clipped and rounded to bytes',
  presence: 'rounds and clips the dehazed picture before texture and clarity',
  repeat:
    "turns and moves each copy by the canvas's own smoothing, not bicubic",
  resize: "scales by the canvas's own smoothing; rounds before keeping details",
  sharpen: 'sharpens from a blur of a shrunk copy past 4 px, rounded to bytes',
  sketch: 'dodges by a byte-rounded gray and a blur of a shrunk copy',
  stack: "sizes shots of another size by the canvas's own smoothing",
  symbols:
    'lays its see-through copies on one canvas in premultiplied bytes, rounded again as it is laid on (2 levels drawn on the CPU)',
  tone: 'judges areas on a 256 px copy, gains rounded to 256 levels',
  transform:
    "tilts by the canvas's own smoothing, not bicubic; fills straightened corners by the sequential fill on bytes, where the GPU fills by the parallel one (another fill, as good)",
  upscale:
    "rounds the model's tiles to bytes; a preview by the canvas's smoothing, not bicubic",
  video:
    "places the frame by the canvas's own smoothing, not bicubic, as Pixels",
};

/** A layer G5's 1 s at 24 MP does not hold, by the user's decision. */
export type LongRunning = {
  /** Why it cannot be held to 1 s. */
  why: string;
  /** The user's decision, and when. */
  decided: string;
  /** Its gate instead: the 2048 px preview within the layer budget (ms, what the 24 MP layer has). */
  previewMs: number;
};

/**
 * Layers that run long on purpose (docs/high-bit-pipeline.md §7, G5): the
 * two exceptions to "every layer 1 s or less at 24 MP" (the bench's
 * verdicts: `performance-judge.ts`). Every other layer's budget stands.
 */
export const LONG_RUNNING: Record<string, LongRunning> = {
  denoise: {
    why: 'SCUNet takes about 1.1M multiply-adds a pixel: 24 MP is at least 13 s at the M1 Pro GPU’s peak, minutes on ONNX Runtime Web; a smaller model or a lower resolution changes the result',
    decided:
      '2026-10-26, the user: "긴 작업으로" (a long-running layer: the model and its quality kept, the 2048 px preview right away, full size in the background, telling its tiles as they are done: denoise-long.spec.ts)',
    previewMs: 1000,
  },
  upscale: {
    why: 'Real-ESRGAN takes about 7 s a megapixel on WebGPU: 24 MP is about 3 minutes',
    decided:
      '2026-12-24, the user: "일단은 예외로 두고 연구대상으로 하고 다른거하다가 디벨롭" (made faster later, as R-13; its preview is the picture enlarged without the model)',
    previewMs: 1000,
  },
};

/**
 * The stand-ins for the models the model layers run (no CDN): the subject
 * is the picture's left half, Remove fills with the mean color round the
 * hole, the upscaler copies each pixel, the denoiser takes a 5×5 mean, and
 * (where `items` name it) the picture is nearer down and to the right.
 * Both engines run the same one, so what is round the model is compared.
 * `instant`: they answer at once and work nothing out, for timing what is
 * round them.
 */
export async function startWithModels(
  page: Page,
  {
    instant = false,
    items = ['cutout', 'erase', 'upscale', 'denoise'],
  }: { instant?: boolean; items?: (keyof typeof STAND_INS)[] } = {},
) {
  for (const item of items) await STAND_INS[item](page, { instant });
  await start(page);
  await modelsKept(page, items);
  // The window hands the model worker its kept models once a photo is
  // open, as a model layer always has one.
  await openImage(page, photo('models.png', 64, 64));
}

/** The items `startWithModels` has stand-ins for. */
const STAND_INS = {
  cutout: stubCutoutModel,
  erase: stubEraseModel,
  upscale: stubUpscaleModel,
  denoise: stubDenoiseModel,
  depth: stubDepthModel,
};

/** Every item the layers of the parity checks and the bench ask a model of: the depth of a Lens blur by depth too. */
export const EVERY_MODEL = Object.keys(STAND_INS) as (keyof typeof STAND_INS)[];

/**
 * Waits until the stand-ins' files are kept on the device. The stubs keep
 * them as the page starts, without waiting (an init script); a file not
 * there when a layer asks for its model is downloaded instead, which the
 * stubs refuse ("Couldn’t load the … model"), and a write that fails (a
 * full disk) is never told. So each file is looked for, written here
 * where it is still missing, and a write that fails says why.
 */
async function modelsKept(page: Page, items: string[]) {
  const files = items.flatMap(keptItem);
  const failed = await page.evaluate(async (files) => {
    const folderOf = async (path: string[], create: boolean) => {
      let folder = await navigator.storage.getDirectory();
      for (const name of path.slice(0, -1)) {
        folder = await folder.getDirectoryHandle(name, { create });
      }
      return folder;
    };
    const sizeOf = async (path: string[]) => {
      try {
        const folder = await folderOf(path, false);
        const handle = await folder.getFileHandle(path[path.length - 1]);
        return (await handle.getFile()).size;
      } catch {
        return -1;
      }
    };
    let left = files;
    const until = Date.now() + 20_000;
    while (left.length && Date.now() < until) {
      const sizes = await Promise.all(left.map(({ path }) => sizeOf(path)));
      left = left.filter((file, i) => sizes[i] !== file.bytes);
      if (left.length) await new Promise((done) => setTimeout(done, 250));
    }
    const out: string[] = [];
    for (const { path, bytes, model } of left) {
      try {
        const folder = await folderOf(path, true);
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
        if ((await sizeOf(path)) !== bytes) throw new Error('not kept');
      } catch (error) {
        out.push(`${path.join('/')}: ${String(error)}`);
      }
    }
    return out;
  }, files);
  if (failed.length) {
    throw new Error(
      `The model stand-ins could not be kept: ${failed.join('; ')}`,
    );
  }
}

/**
 * Drawing cases the 8-bit engine draws otherwise (docs/high-bit-pipeline.md
 * §7), held only to the exact drawing; their 8-bit numbers are reported.
 */
export const DRAWN_OTHERWISE: Record<string, string> = {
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
  'shape pattern, see-through':
    'holds the see-through tile premultiplied in bytes, and reads the pattern as `shape pattern` does',
  // 3D: every face and the hair of its color round it laid on one canvas in
  // bytes, each over the rounded edges of those behind it, thousands of
  // times over: 2.8–12.8 levels drawn on the CPU. A Mac's canvas lays an
  // edge pixel's samples over the samples behind, not its share over what
  // shows, so faces that meet leave no edge there: 63–128 levels
  // (docs/build/items/E-22.md).
  'shape 3D star revolved': 'lays 4,800 faces on one canvas in bytes',
  'shape 3D beveled both sides, twisted':
    'lays its faces on one canvas in bytes',
  'shape 3D inflated, small':
    'lays its faces, many to a pixel, on one canvas in bytes',
  'path 3D extruded, a hole': 'lays its faces on one canvas in bytes',
  'shape 3D extruded, turned, slanted, flipped':
    'lays its faces on one canvas in bytes',
  'shape 3D revolved past the edges': 'lays its faces on one canvas in bytes',
  'shape 3D extruded, a front larger than a page':
    'lays its faces on one canvas in bytes',
  'shape 3D extruded, artwork on its front':
    "lays its faces on one canvas in bytes, and clips the artwork at the front's edge as the picture's canvas clips a path",
  'shape 3D revolved, a picture round it':
    'lays its faces on one canvas in bytes, and bends the picture in bytes, a canvas drawn on the CPU clipping it hard',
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

/**
 * G3 scenes whose 8-bit golden is wrong (docs/high-bit-pipeline.md §7):
 * held to their steps worked out exactly in floats instead (`scene-exact`,
 * the parts each held to their own exact results), within 1/4096 as the
 * parts are; how far the golden is off is reported. The golden is as far
 * from the exact result as from the GPU's, in each.
 */
export const SCENES_OLD_IS_WRONG: Record<string, string> = {
  'masks: a soft ellipse and a linear gradient':
    "clips Exposure's light past white before its mask mixes it (34.7 levels; 2.5 with it clipped first), feathers the mask by the canvas's blur (1.6 with that mask too), and works Hue on bytes",
  'an adjustment inside a board, boards nested':
    "holds the board's see-through edge premultiplied in bytes, then Exposure brightens the rounding 2.3 times (1.26 levels)",
  'clipping by shape and by brightness':
    'dithers the gradients (as its drawing cases do), and the brightness mask is read from them in bytes (1.37 levels)',
  'Blend If, faded':
    'rounds how much shows to a byte and mixes in premultiplied bytes (1.01 levels; the GPU is the exact weight, (180 − 101.62) / 120, to 0.01)',
  'a layer style: stroke, soft shadow, glow, bevel':
    'rounds each step of its effects’ masks and every canvas it draws them on, as its style cases do (3.66 levels)',
};

/**
 * The gpu-parity checks whose reference is the 8-bit engine as the 2D
 * canvas draws it, by the part they are in: left out on a project whose
 * canvas draws on the CPU (SwiftShader's, `canvas: 'cpu'`), as its goldens
 * are, why. Chromium's CPU canvas lays on a part opacity, an edge and a
 * dab by 8-bit arithmetic of its own, a level or two from what its GPU
 * canvas gives. There the GPU engine is held to its exact formulas: every
 * `gpu …` and `exact …` check stays (docs/high-bit-pipeline.md, G3 and
 * G8). The 8-bit engine goes at P7.
 */
export const EIGHT_BIT_ON_CPU_CANVAS: Record<string, string> = {
  blend:
    'the CPU canvas lays a layer on at part opacity by its own 8-bit arithmetic: 1.1–2.1 levels from the GPU at 60 % (source-over, darken, multiply, lighten, overlay, hard light, difference, exclusion)',
  drawing:
    "the CPU canvas antialiases and lays on outlines, holes, underlines and dabs by its own 8-bit arithmetic: 1.1–1.5 levels from the GPU's floats over the same coverage",
};

/** Whether this project holds a gpu-parity part to the 8-bit engine its 2D canvas draws (`EIGHT_BIT_ON_CPU_CANVAS`). */
export const heldToEightBit = (part: string) =>
  test.info().project.metadata?.canvas !== 'cpu' ||
  !Object.hasOwn(EIGHT_BIT_ON_CPU_CANVAS, part);
