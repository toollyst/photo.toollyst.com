import { dither8 } from '../codecs/dither';
import { sample16 } from '../codecs/float-picture';
import { rgbOfHex } from '../core/color-space';
import type { Rect, Size } from '../core/types';
import { bandingOf, ramp16 } from './banding';
import {
  bytesOf,
  farthest,
  layerOf,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { createCanvas, scaledCopy } from './canvas';
import {
  areaPixels,
  fitSide,
  previewScaleOf,
  scaledSize,
  thumbnailSizeOf,
} from './copy-sizes';
import { thumbnailOf } from './encode';
import { exactMapped, exactShrunk } from './exact';
import { copyOf } from './frames';
import { previewPicture, scaledPicture, thumbnailPicture } from './gpu/copies';
import { gpuDevice } from './gpu/device';
import { emptyPicture } from './gpu/empty';
import {
  closePicture,
  floatsOf,
  levelsOf,
  newPicture,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from './gpu/picture';
import {
  ditheredLevelsOf,
  floatPictureOf,
  measuredFloatsOf,
} from './gpu/readout';
import { meshOf } from './gpu/resample';
import { screenFrameOf } from './gpu/screen';

/*
 * Worker only. The GPU parts a picture leaves the engine's steps by,
 * against what they stand for (`bench.ts`'s `parityPart`,
 * docs/high-bit-pipeline.md §5 P1): its smaller copies (`copies`: the
 * preview, the thumbnail, the part an agent measures), a board's empty
 * picture (`empty`), the frame for the screen (`frame`) and the read-back
 * for files and the agent (`readout`). Each returns its cases in levels of
 * 255: `gpu …` the GPU part's distance from the exact result, `8-bit …`
 * the 8-bit engine's (reported), `area …` the GPU copy's from the exact
 * mean of what each pixel covers (reported), and counts and sizes by name.
 */

/** An opaque photo and a see-through layer, `width` × `height`. */
function picturesOf(width: number, height: number) {
  return {
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  };
}

/** Each test picture on the GPU with its floats as the GPU holds them. */
async function eachPicture(
  width: number,
  height: number,
  compare: (
    name: string,
    picture: Picture,
    floats: Float32Array,
    bitmap: ImageBitmap,
  ) => Promise<void>,
) {
  const device = await gpuDevice();
  const pictures = picturesOf(width, height);
  for (const [name, bitmap] of Object.entries(pictures)) {
    const picture = pictureOfBitmap(device, bitmap);
    try {
      await compare(name, picture, await floatsOf(device, picture), bitmap);
    } finally {
      closePicture(device, picture);
    }
  }
  pictures['see-through'].close();
}

const wholeOf = (size: Size): Rect => ({
  x: 0,
  y: 0,
  width: size.width,
  height: size.height,
});

/** `box` of a `size` picture's floats drawn at `to` as `scaledPicture` draws it, unrounded. */
function exactScaled(
  floats: Float32Array,
  size: Size,
  to: Size,
  box: Rect = wholeOf(size),
) {
  const kx = to.width / box.width;
  const ky = to.height / box.height;
  const mesh = meshOf(
    (s, t) => [(s * size.width - box.x) * kx, (t * size.height - box.y) * ky],
    to,
    null,
  );
  if (!mesh) throw new Error('The copy lands off the picture.');
  return exactMapped(
    floats,
    size.width,
    size.height,
    mesh.points,
    1,
    to,
    false,
  );
}

/** A picture's floats over an opaque `matte`, unrounded. */
function overMatte(floats: Float32Array, matte: string) {
  const ground = rgbOfHex(matte).map((v) => v / 255);
  const out = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i += 4) {
    const a = floats[i + 3];
    for (let c = 0; c < 3; c++) {
      out[i + c] = floats[i + c] * a + ground[c] * (1 - a);
    }
    out[i + 3] = 1;
  }
  return out;
}

/** The floats of `picture` read back, the picture let go. */
async function readAndClose(device: GPUDevice, picture: Picture) {
  try {
    return await floatsOf(device, picture);
  } finally {
    closePicture(device, picture);
  }
}

/** A picture's floats with colors pushed past white and below black (×2.5 − 0.3). */
const brightened = (floats: Float32Array) =>
  floats.map((v, i) => (i % 4 === 3 ? v : v * 2.5 - 0.3));

const MATTE = '#ffeedd';

/**
 * The preview copy, the thumbnail (and over a matte) and the part an
 * agent measures, against the same drawing in floats; the 8-bit engine's
 * copies (the canvas's own smoothing) and the GPU's distance from the
 * exact area mean are reported. A real preview on a photo past 2560 px
 * too, and values past white kept by the measured part.
 */
export async function parityCopies(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const size = { width, height };
  await eachPicture(width, height, async (name, picture, floats, bitmap) => {
    // A 24 MP photo's preview is a third of it: the same ratio here.
    const ratio = scaledSize(size, 2048 / 6000);
    const thumbnail = thumbnailSizeOf(size);
    const copies: [string, Size, Picture, ImageBitmap][] = [
      [
        'preview ratio',
        ratio,
        scaledPicture(device, picture, ratio),
        scaledCopy(bitmap, ratio.width, ratio.height),
      ],
      [
        'thumbnail',
        thumbnail,
        thumbnailPicture(device, picture),
        await createImageBitmap(await thumbnailOf(bitmap)),
      ],
    ];
    for (const [how, to, result, old] of copies) {
      const gpu = await readAndClose(device, result);
      const exact = exactScaled(floats, size, to);
      out[`gpu ${how} ${name}`] = shownApart(gpu, exact);
      out[`8-bit ${how} ${name}`] = shownApart(bytesOf(old), exact);
      out[`area ${how} ${name}`] = shownApart(
        gpu,
        exactShrunk(floats, width, height, to.width, to.height),
      );
      old.close();
    }
    const exactMatte = overMatte(exactScaled(floats, size, thumbnail), MATTE);
    out[`gpu thumbnail matte ${name}`] = shownApart(
      await readAndClose(device, thumbnailPicture(device, picture, MATTE)),
      exactMatte,
    );
    const oldMatte = await createImageBitmap(await thumbnailOf(bitmap, MATTE));
    out[`8-bit thumbnail matte ${name}`] = shownApart(
      bytesOf(oldMatte),
      exactMatte,
    );
    oldMatte.close();
    // The part an agent measures: at its own pixels, and fit to a side.
    const area = { x: 0.13, y: 0.21, width: 0.5, height: 0.4 };
    const box = areaPixels(area, size);
    const own = await measuredFloatsOf(device, picture, area, 4096);
    out[`gpu measured own size ${name}`] = farthest(
      own.data,
      (await floatPictureOf(device, picture, box)).data,
    );
    const fit = fitSide(box, 100);
    const measured = await measuredFloatsOf(device, picture, area, 100);
    const exact = exactScaled(floats, size, fit, box);
    out[`gpu measured fit ${name}`] = shownApart(measured.data, exact);
    // As `pixelsForAgent` draws it with the canvas.
    const [, context] = createCanvas(fit.width, fit.height);
    context.drawImage(
      bitmap,
      box.x,
      box.y,
      box.width,
      box.height,
      0,
      0,
      fit.width,
      fit.height,
    );
    out[`8-bit measured fit ${name}`] = shownApart(
      context.getImageData(0, 0, fit.width, fit.height).data,
      exact,
    );
  });
  // A photo past 2560 px: its preview is 2048 px on the long side.
  const large = { width: 2600, height: 1950 };
  const bitmap = pictureOf(large.width, large.height);
  const picture = pictureOfBitmap(device, bitmap);
  const floats = await floatsOf(device, picture);
  const to = scaledSize(large, previewScaleOf(large));
  const preview = previewPicture(device, picture);
  if (!preview) throw new Error('A photo past 2560 px has no preview.');
  if (preview.width !== to.width || preview.height !== to.height) {
    throw new Error(`The preview is ${preview.width} × ${preview.height} px.`);
  }
  const gpu = await readAndClose(device, preview);
  const exact = exactScaled(floats, large, to);
  out['gpu preview 2600'] = shownApart(gpu, exact);
  const old = scaledCopy(bitmap, to.width, to.height);
  out['8-bit preview 2600'] = shownApart(bytesOf(old), exact);
  old.close();
  out['area preview 2600'] = shownApart(
    gpu,
    exactShrunk(floats, large.width, large.height, to.width, to.height),
  );
  closePicture(device, picture);
  // Past white and below black, measured as they are.
  const bright = brightened(
    await readAndClose(
      device,
      pictureOfBitmap(device, pictureOf(width, height)),
    ),
  );
  const brightPicture = pictureOfFloats(device, width, height, bright);
  const all = { x: 0, y: 0, width: 1, height: 1 };
  const kept = await measuredFloatsOf(device, brightPicture, all, 1e6);
  out['gpu measured past white'] = farthest(kept.data, bright);
  out['brightest measured'] = kept.data.reduce((a, v) => Math.max(a, v), 0);
  out['darkest measured'] = kept.data.reduce((a, v) => Math.min(a, v), 0);
  closePicture(device, brightPicture);
  return out;
}

/**
 * A board's empty picture: taken from the pool (a texture another picture
 * of its size let go) and cleared whole, or one color, past 0–1 too,
 * exactly. The 8-bit engine's blank canvas for comparison.
 */
export async function parityEmpty(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const used = pictureOfBitmap(device, pictureOf(width, height));
  const texture = used.texture;
  closePicture(device, used);
  const clear = emptyPicture(device, width, height);
  out['from the pool'] = clear.texture === texture ? 1 : 0;
  out['gpu clear'] = farthest(
    await readAndClose(device, clear),
    new Float32Array(width * height * 4),
  );
  const color = [0.2, 1.7, -0.3, 0.6];
  const filled = await readAndClose(
    device,
    emptyPicture(device, width, height, color),
  );
  out['gpu color'] = farthest(
    filled,
    Float32Array.from({ length: filled.length }, (_, i) => color[i % 4]),
  );
  const [blank, context] = createCanvas(width, height);
  out['8-bit clear'] = context
    .getImageData(0, 0, blank.width, blank.height)
    .data.reduce((a, v) => Math.max(a, v), 0);
  return out;
}

/** An ImageBitmap's premultiplied colors and alpha as it holds them, in levels. */
async function premultipliedOf(device: GPUDevice, bitmap: ImageBitmap) {
  const picture = newPicture(device, bitmap.width, bitmap.height);
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { texture: picture.texture, premultipliedAlpha: true },
    [bitmap.width, bitmap.height],
  );
  const floats = await readAndClose(device, picture);
  return floats.map((v) => v * 255);
}

/** Floats as an SDR screen shows them: clipped, premultiplied, in levels. */
function shownOnScreen(floats: Float32Array) {
  const out = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i += 4) {
    const a = Math.min(1, Math.max(0, floats[i + 3]));
    for (let c = 0; c < 3; c++) {
      out[i + c] = Math.min(1, Math.max(0, floats[i + c])) * a * 255;
    }
    out[i + 3] = a * 255;
  }
  return out;
}

const levelsApart = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  return Math.round(max * 1000) / 1000;
};

/**
 * The frame for the screen, read back as the bitmap holds it
 * (premultiplied): against the picture clipped and premultiplied, whole
 * and fit to a side (against the GPU's own smaller copy, which `copies`
 * holds to the exact one), past white too; an opaque frame against the
 * 8-bit file's dithered bytes. The 8-bit engine's frame at a side is
 * reported.
 */
export async function parityFrame(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const side = Math.round(Math.max(width, height) * 0.4);
  await eachPicture(width, height, async (name, picture, floats, bitmap) => {
    const frame = screenFrameOf(device, picture);
    const held = await premultipliedOf(device, frame);
    frame.close();
    out[`gpu frame ${name}`] = levelsApart(held, shownOnScreen(floats));
    if (name === 'opaque') {
      out['gpu frame as the file opaque'] = levelsApart(
        held,
        await ditheredLevelsOf(device, picture),
      );
    }
    const to = fitSide(picture, side);
    const small = await readAndClose(
      device,
      scaledPicture(device, picture, to),
    );
    const sideFrame = screenFrameOf(device, picture, side);
    out[`frame size ${name}`] =
      sideFrame.width === to.width && sideFrame.height === to.height ? 1 : 0;
    out[`gpu frame at side ${name}`] = levelsApart(
      await premultipliedOf(device, sideFrame),
      shownOnScreen(small),
    );
    sideFrame.close();
    const old = await copyOf(bitmap, side);
    out[`8-bit frame at side ${name}`] = shownApart(
      bytesOf(old),
      exactScaled(floats, picture, to),
    );
    old.close();
    const bright = brightened(floats);
    const brightPicture = pictureOfFloats(device, width, height, bright);
    const brightFrame = screenFrameOf(device, brightPicture);
    out[`gpu frame past white ${name}`] = levelsApart(
      await premultipliedOf(device, brightFrame),
      shownOnScreen(bright),
    );
    brightFrame.close();
    closePicture(device, brightPicture);
  });
  return out;
}

/** How many bytes of `a` and `b` differ, and by how much at most. */
function bytesDiffer(a: ArrayLike<number>, b: ArrayLike<number>) {
  let count = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) count++;
    max = Math.max(max, d);
  }
  return { count, max };
}

/**
 * Reading a picture back: dithered to 8 bits on the GPU against `dither8`
 * of its floats (the same bytes: both work the level out in whole
 * numbers) and against the exact value (under a level), a part read alone
 * against the whole, past white; an 8-bit picture (every level at every
 * threshold, as floats and as an 8-bit bitmap) dithered to its own bytes
 * (RT-146); banding on a 16-bit sky-like ramp rounded (`levelsOf`) and
 * dithered; every 16-bit level read back as itself; and how long each
 * read takes.
 */
export async function parityReadout(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const check = async (key: string, picture: Picture, floats: Float32Array) => {
    let at = performance.now();
    const gpu = await ditheredLevelsOf(device, picture);
    out[`ms dithered ${key}`] = Math.round(performance.now() - at);
    at = performance.now();
    await floatsOf(device, picture);
    out[`ms floats ${key}`] = Math.round(performance.now() - at);
    const cpu = dither8({ data: floats, width, height });
    const differ = bytesDiffer(gpu, cpu);
    out[`gpu dither ${key}`] = differ.max;
    out[`bytes off dither8 ${key}`] = differ.count;
    out[`gpu dither exact ${key}`] = levelsApart(
      gpu,
      floats.map((v) => Math.min(1, Math.max(0, v)) * 255),
    );
    const box = { x: 37, y: 11, width: 200, height: 99 };
    const part = await ditheredLevelsOf(device, picture, box);
    let partOff = 0;
    for (let y = 0; y < box.height; y++) {
      for (let i = 0; i < box.width * 4; i++) {
        const whole = gpu[((box.y + y) * width + box.x) * 4 + i];
        if (part[y * box.width * 4 + i] !== whole) partOff++;
      }
    }
    out[`gpu dither part ${key}`] = partOff;
    out[`8-bit rounded exact ${key}`] = levelsApart(
      await levelsOf(device, picture),
      floats.map((v) => Math.min(1, Math.max(0, v)) * 255),
    );
  };
  await eachPicture(width, height, async (name, picture, floats) => {
    await check(name, picture, floats);
    const bright = brightened(floats);
    const brightPicture = pictureOfFloats(device, width, height, bright);
    await check(`past white ${name}`, brightPicture, bright);
    closePicture(device, brightPicture);
  });
  // An 8-bit picture nobody edited: every level, across and down, on the
  // GPU as floats and from an 8-bit bitmap, dithered to exactly its bytes.
  const [eightWidth, eightHeight] = [4096, 256];
  const eight = new ImageData(eightWidth, eightHeight);
  for (let y = 0; y < eightHeight; y++) {
    for (let x = 0; x < eightWidth; x++) {
      const i = (y * eightWidth + x) * 4;
      eight.data[i] = x % 256;
      eight.data[i + 1] = y;
      eight.data[i + 2] = (x + y) % 256;
      eight.data[i + 3] = 255;
    }
  }
  const [eightCanvas, eightContext] = createCanvas(eightWidth, eightHeight);
  eightContext.putImageData(eight, 0, 0);
  for (const [how, picture] of [
    [
      'floats',
      pictureOfFloats(
        device,
        eightWidth,
        eightHeight,
        Float32Array.from(eight.data, (b) => b / 255),
      ),
    ],
    ['bitmap', pictureOfBitmap(device, eightCanvas)],
  ] as const) {
    out[`bytes off 8-bit levels ${how}`] = bytesDiffer(
      await ditheredLevelsOf(device, picture),
      eight.data,
    ).count;
    closePicture(device, picture);
  }
  // A sky: 4096 px across a twentieth of the range, in 16-bit steps.
  const across = 4096;
  const rows = 8;
  const ramp = ramp16(across, rows, 13107, 16384);
  const rampPicture = pictureOfFloats(device, across, rows, ramp);
  const truth = Array.from({ length: across }, (_, x) => ramp[x * 4] * 255);
  const rowOf = (bytes: ArrayLike<number>, y: number) =>
    Array.from({ length: across }, (_, x) => bytes[(y * across + x) * 4]);
  for (const [how, bytes] of [
    ['rounded', await levelsOf(device, rampPicture)],
    ['dithered', await ditheredLevelsOf(device, rampPicture)],
  ] as const) {
    let run = 0;
    let mean = 0;
    let mean16 = 0;
    for (let y = 0; y < rows; y++) {
      const banding = bandingOf(rowOf(bytes, y), truth);
      run = Math.max(run, banding.longestRun);
      mean = Math.max(mean, banding.worstMean);
      mean16 = Math.max(
        mean16,
        bandingOf(rowOf(bytes, y), truth, 16).worstMean,
      );
    }
    out[`banding ${how} longest run`] = run;
    out[`banding ${how} worst mean 64`] = mean;
    out[`banding ${how} worst mean 16`] = mean16;
  }
  closePicture(device, rampPicture);
  // Every 16-bit level, read back for a 16-bit file.
  const levels = new Float32Array(256 * 256 * 4);
  for (let k = 0; k < 65536; k++) {
    levels.set([k / 65535, (65535 - k) / 65535, k / 65535, 1], k * 4);
  }
  const levelsPicture = pictureOfFloats(device, 256, 256, levels);
  const read = await floatPictureOf(device, levelsPicture);
  let off = 0;
  for (let k = 0; k < 65536; k++) {
    off = Math.max(
      off,
      Math.abs(sample16(read.data[k * 4]) - k),
      Math.abs(sample16(read.data[k * 4 + 1]) - (65535 - k)),
    );
  }
  out['16-bit levels off'] = off;
  closePicture(device, levelsPicture);
  return out;
}
