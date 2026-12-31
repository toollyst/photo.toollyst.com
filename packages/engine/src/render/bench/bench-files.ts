import { linearOf, sample16 } from '../../codecs/float-picture';
import { readFloatTiff } from '../../codecs/float-tiff';
import { decodePngFloat } from '../../codecs/png-float';
import { decodeTiffFloat } from '../../codecs/tiff';
import { rowBands } from '../../core/pixels/picture-tiles';
import type { Piece } from '../../core/pixels/pieces';
import type { OutputSettings } from '../../core/types';
import { pictureOfAssetFile } from '../assets';
import { areaFileOfMask, areaReportOf, cutOut, cutOutPicture } from '../bake';
import { createCanvas } from '../canvas';
import { DEFAULT_OUTPUT, encodeBitmap, encodePicture } from '../encode';
import { basePicture, basePictureOfPicture } from '../export/base-picture';
import { encodeDocument, encodeDocumentOfPicture } from '../export/pdf';
import { encodePieces, encodePiecesOfPicture } from '../export/tiles';
import { readPixelFile } from '../files';
import { mattedPicture } from '../gpu/copies';
import { gpuDevice } from '../gpu/device';
import { emptyPicture } from '../gpu/empty';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
  READ_BAND_BYTES,
} from '../gpu/picture';
import { ditheredLevelsOf } from '../gpu/readout';
import { keepInside } from '../mask/mask';
import { cutPictureOf, cutPictureOfPicture } from '../screen/drawn';
import { NO_SETTINGS } from '../state';
import { traceBytesOfPicture } from '../trace';
import { bytesOf, layerOf, pictureOf } from './bench-pictures';

/*
 * Worker only. The files the GPU engine's picture leaves by (P7's WP4a
 * and WP5a, docs/high-bit-pipeline.md §5), against the 8-bit engine's, on
 * the same 8-bit input (the bitmap's bytes, on the GPU as b / 255):
 * `parityEncode` (every file kind, a JPEG's matte, size search, notes,
 * pieces, the PDF, a vector file's pictures, the dither read in bands)
 * and `parityBake` (a bake's and an area's float TIFFs, an asset read
 * back to a picture, a trace's bytes), and exactly on floats (values past
 * 0–1 keep every bit through a bake). `bench.ts`'s `parityPart` runs
 * them; counts and levels by name: `files differ …` 1 when the two files
 * aren't byte for byte the same, `… off` how many values (or how far, in
 * levels) apart.
 */

/** The bitmap's bytes, on the GPU as they are (b / 255). */
function pictureOfBytes(
  device: GPUDevice,
  bytes: Uint8ClampedArray,
  width: number,
  height: number,
): Picture {
  return pictureOfFloats(
    device,
    width,
    height,
    Float32Array.from(bytes, (b) => b / 255),
  );
}

async function bytesOfBlob(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** 1 when the two files aren't byte for byte the same, else 0. */
async function filesDiffer(a: Blob, b: Blob): Promise<number> {
  const [x, y] = await Promise.all([bytesOfBlob(a), bytesOfBlob(b)]);
  if (x.length !== y.length || a.type !== b.type) return 1;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return 1;
  return 0;
}

/** The largest difference between two byte arrays, in levels; NaN when their sizes differ. */
function levelsOff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Number.NaN;
  let most = 0;
  for (let i = 0; i < a.length; i++) {
    most = Math.max(most, Math.abs(a[i] - b[i]));
  }
  return most;
}

/** How many values of two arrays differ; NaN when their sizes do. */
function countOff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Number.NaN;
  let off = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) off++;
  return off;
}

/** How many floats of two arrays differ in any bit; NaN when their sizes do. */
function wordsOff(a: Float32Array, b: Float32Array): number {
  return countOff(
    new Uint32Array(a.buffer, a.byteOffset, a.length),
    new Uint32Array(b.buffer, b.byteOffset, b.length),
  );
}

/** A browser-encoded file's straight RGBA bytes. */
async function decodedBytes(blob: Blob): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(blob);
  try {
    return bytesOf(bitmap);
  } finally {
    bitmap.close();
  }
}

/** A see-through spot: clear around a soft disc of colors, `width` × `height`. */
function spotOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(0, 0, width, height);
  across.addColorStop(0, '#e03050');
  across.addColorStop(1, '#2080f0');
  const disc = context.createRadialGradient(
    width * 0.4,
    height * 0.55,
    0,
    width * 0.4,
    height * 0.55,
    height * 0.2,
  );
  disc.addColorStop(0, 'rgb(0 0 0 / 1)');
  disc.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = disc;
  context.fillRect(0, 0, width, height);
  return canvas.transferToImageBitmap();
}

/** A soft-edged ellipse mask, alpha where the area is, and its bytes. */
function maskOf(width: number, height: number) {
  const [canvas, context] = createCanvas(width, height);
  context.filter = `blur(${Math.round(height / 40)}px)`;
  context.fillStyle = '#000';
  context.beginPath();
  context.ellipse(
    width * 0.55,
    height * 0.45,
    width * 0.25,
    height * 0.2,
    0.3,
    0,
    Math.PI * 2,
  );
  context.fill();
  return { canvas, bytes: context.getImageData(0, 0, width, height).data };
}

/**
 * Two cuts (a bake's float TIFF and its box) put back in their frame, as
 * they show (each color times its alpha, and the alpha): the largest
 * difference in levels of 255. A faint edge one keeps and the other
 * rounds away counts as what it shows.
 */
async function shownCutsApart(
  frame: { width: number; height: number },
  a: { blob: Blob; x: number; y: number; width: number; height: number },
  b: { blob: Blob; x: number; y: number; width: number; height: number },
): Promise<number> {
  const placed = async (cut: typeof a) => {
    const floats = (await readPixelFile(cut.blob)).data;
    const out = new Float32Array(frame.width * frame.height * 4);
    for (let y = 0; y < cut.height; y++) {
      out.set(
        floats.subarray(y * cut.width * 4, (y + 1) * cut.width * 4),
        ((cut.y + y) * frame.width + cut.x) * 4,
      );
    }
    return out;
  };
  const [x, y] = await Promise.all([placed(a), placed(b)]);
  let most = 0;
  for (let i = 0; i < x.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      most = Math.max(
        most,
        Math.abs(x[i + c] * x[i + 3] - y[i + c] * y[i + 3]) * 255,
      );
    }
    most = Math.max(most, Math.abs(x[i + 3] - y[i + 3]) * 255);
  }
  return most;
}

/**
 * Floats past 0–1 (brighter than white, under black) over a clear
 * border, alpha 0–1: what a 32-bit bake holds and an 8-bit one couldn't.
 */
function brightFloats(width: number, height: number): Float32Array {
  const data = new Float32Array(width * height * 4);
  for (let y = Math.floor(height / 5); y < Math.floor((height * 3) / 4); y++) {
    for (let x = Math.floor(width / 6); x < Math.floor((width * 4) / 5); x++) {
      const i = (y * width + x) * 4;
      data[i] = 2.19 + x / width;
      data[i + 1] = -0.143 * (y / height);
      data[i + 2] = Math.fround(1 / 3) + (x % 7) * 1e-7;
      data[i + 3] = (x + y) % 5 === 0 ? 0.37 : 1;
    }
  }
  return data;
}

const output = (over: Partial<OutputSettings>): OutputSettings => ({
  ...DEFAULT_OUTPUT,
  ...over,
});

/** The file kinds that are byte for byte the same from the same 8-bit input. */
const SAME_FILES: Record<string, OutputSettings> = {
  'tiff 8': output({ format: 'image/tiff', depth: 8 }),
  gif: output({ format: 'image/gif' }),
  'png-8': output({ format: 'image/png', png8: true, colors: 64 }),
  'png-8 dithered': output({
    format: 'image/png',
    png8: true,
    colors: 32,
    dither: true,
  }),
  'png 16': output({ format: 'image/png', depth: 16 }),
  'tiff 16': output({ format: 'image/tiff', depth: 16 }),
  'tiff 32': output({ format: 'image/tiff', depth: 32 }),
  'exr 16': output({ format: 'image/x-exr', depth: 16 }),
  'tiff 16 adobe': output({
    format: 'image/tiff',
    depth: 16,
    profile: 'adobe-rgb',
  }),
};

/** The file kinds the browser encodes, compared as decoded levels. */
const BROWSER_FILES: Record<string, OutputSettings> = {
  png: output({ format: 'image/png' }),
  jpeg: output({ format: 'image/jpeg', quality: 90 }),
  webp: output({ format: 'image/webp', quality: 90 }),
};

/**
 * Settings whose note says the file isn't quite what was asked. Not AVIF:
 * the 8-bit engine can't make one and saves a PNG, saying so, where this one
 * makes it (`engine/files/hdr-files.spec.ts` holds it to the picture).
 */
const NOTED: Record<string, OutputSettings> = {
  'png at 32': output({ format: 'image/png', depth: 32 }),
  'png-8 at 16': output({ format: 'image/png', png8: true, depth: 16 }),
  'jpeg at 16': output({ format: 'image/jpeg', depth: 16 }),
};

/** The encoded files of `encodePicture` against `encodeBitmap` (WP4a). */
export async function parityEncode(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const inputs = {
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  };
  for (const [name, bitmap] of Object.entries(inputs)) {
    const bytes = bytesOf(bitmap);
    const picture = pictureOfBytes(device, bytes, width, height);
    try {
      for (const [kind, settings] of Object.entries(SAME_FILES)) {
        const [a, b] = await Promise.all([
          encodeBitmap(bitmap, settings, 'image/png'),
          encodePicture(device, picture, settings, 'image/png'),
        ]);
        out[`files differ ${kind} ${name}`] = await filesDiffer(a.blob, b.blob);
      }
      for (const [kind, settings] of Object.entries(BROWSER_FILES)) {
        const a = await encodeBitmap(bitmap, settings, 'image/png');
        const b = await encodePicture(device, picture, settings, 'image/png');
        out[`levels off ${kind} ${name}`] = levelsOff(
          await decodedBytes(a.blob),
          await decodedBytes(b.blob),
        );
      }
      for (const [kind, settings] of Object.entries(NOTED)) {
        const a = await encodeBitmap(bitmap, settings, 'image/png');
        const b = await encodePicture(device, picture, settings, 'image/png');
        out[`notes differ ${kind} ${name}`] =
          a.note === b.note && a.blob.type === b.blob.type ? 0 : 1;
      }
      // A JPEG's matte: blended in floats on the GPU, then dithered,
      // against the canvas's 8-bit fill and draw.
      const [, context] = createCanvas(width, height);
      context.fillStyle = '#336699';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0);
      const matted = mattedPicture(device, picture, '#336699');
      out[`gpu matte ${name}`] = levelsOff(
        await ditheredLevelsOf(device, matted),
        context.getImageData(0, 0, width, height).data,
      );
      closePicture(device, matted);
      // Fit a size: the picture's file fits, and both say the same way
      // they got there (shrunk, low quality …); the smaller copies differ
      // (the GPU's exact mean, the canvas's smoothing), so their sizes may.
      const fit = output({ format: 'image/jpeg', targetKB: 6, shrink: true });
      const a = await encodeBitmap(bitmap, fit, 'image/png');
      const b = await encodePicture(device, picture, fit, 'image/png');
      out[`fit over ${name}`] = Math.max(0, b.blob.size - 6000);
      out[`fit notes alike ${name}`] =
        a.note?.split(' ')[0] === b.note?.split(' ')[0] ? 1 : 0;
      out[`fit width apart ${name}`] = Math.abs(a.width - b.width);
    } finally {
      closePicture(device, picture);
    }
  }
  await deepFiles(device, width, height, out);
  await bandedDither(device, out);
  await piecesAndPages(device, width, height, out);
  await vectorPictures(device, width, height, out);
  return out;
}

/** A float picture past 0–1 saved deep: its own values, not 8-bit levels. */
async function deepFiles(
  device: GPUDevice,
  width: number,
  height: number,
  out: Record<string, number>,
) {
  const floats = brightFloats(width, height);
  const picture = pictureOfFloats(device, width, height, floats);
  try {
    const tiff = await encodePicture(
      device,
      picture,
      output({ format: 'image/tiff', depth: 32 }),
      'image/png',
    );
    const back = await decodeTiffFloat(await bytesOfBlob(tiff.blob));
    let most = 0;
    for (let i = 0; i < floats.length; i++) {
      const want = i % 4 === 3 ? floats[i] : linearOf(floats[i]);
      const scale = Math.max(1, Math.abs(want));
      most = Math.max(most, Math.abs(back.data[i] - want) / scale);
    }
    // Relative, in millionths.
    out['float tiff 32 off'] = Math.round(most * 1e6);
    const png = await encodePicture(
      device,
      picture,
      output({ format: 'image/png', depth: 16 }),
      'image/png',
    );
    const read = await decodePngFloat(await bytesOfBlob(png.blob));
    let off = 0;
    for (let i = 0; i < floats.length; i++) {
      // A clear pixel's color isn't kept.
      if (floats[i - (i % 4) + 3] === 0) continue;
      off = Math.max(
        off,
        Math.abs(Math.round(read.data[i] * 65535) - sample16(floats[i])),
      );
    }
    out['float png 16 levels off'] = off;
  } finally {
    closePicture(device, picture);
  }
}

/**
 * An 8-bit picture over a band of rows tall, dithered a band at a time:
 * exactly its levels (RT-146), however many bands it took.
 */
async function bandedDither(device: GPUDevice, out: Record<string, number>) {
  const width = 4096;
  const height = Math.floor(READ_BAND_BYTES / (width * 4)) + 37;
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      bytes[i] = x % 256;
      bytes[i + 1] = y % 256;
      bytes[i + 2] = (x * 3 + y) % 256;
      bytes[i + 3] = 255 - (y % 7);
    }
  }
  const picture = pictureOfBytes(device, bytes, width, height);
  try {
    out['bytes off banded dither'] = countOff(
      await ditheredLevelsOf(device, picture),
      bytes,
    );
    out['banded dither bands'] = rowBands(
      height,
      width * 4,
      Math.min(
        READ_BAND_BYTES,
        device.limits.maxBufferSize,
        device.limits.maxStorageBufferBindingSize,
      ),
    ).length;
  } finally {
    closePicture(device, picture);
  }
}

/** A split's pieces and a PDF's pages, a box copied out of the picture each. */
async function piecesAndPages(
  device: GPUDevice,
  width: number,
  height: number,
  out: Record<string, number>,
) {
  const bitmap = pictureOf(width, height);
  const bytes = bytesOf(bitmap);
  const picture = pictureOfBytes(device, bytes, width, height);
  const half = Math.round(width / 2);
  const pieces: Piece[] = [
    { x: 0, y: 0, width: half, height },
    { x: half, y: 0, width: width - half, height },
    // Reaching past the picture: clear there.
    { name: 'past', x: width - 50, y: height - 40, width: 120, height: 90 },
  ];
  const settings = {
    ...NO_SETTINGS,
    output: output({ format: 'image/tiff', depth: 8 }),
  };
  try {
    const live = () => true;
    const a = await encodePieces(bitmap, pieces, settings, 'image/png', live);
    const b = await encodePiecesOfPicture(
      device,
      picture,
      pieces,
      settings,
      'image/png',
      live,
    );
    let differ = a.length === b.length ? 0 : 1;
    for (let k = 0; k < Math.min(a.length, b.length); k++) {
      differ += await filesDiffer(a[k].blob, b[k].blob);
      if (a[k].name !== b[k].name) differ++;
    }
    out['pieces files differ'] = differ;
    out.pieces = b.length;
    const pdf = {
      photos: [],
      size: 'a4',
      orientation: 'auto',
      margin: 'small',
      quality: 85,
    };
    const one = await encodeDocument(bitmap, pdf, [], live);
    const two = await encodeDocumentOfPicture(
      device,
      picture,
      pdf,
      [],
      live,
      async () => null,
    );
    out['pdf differs'] = await filesDiffer(one.blob, two.blob);
    const boards = await encodeDocumentOfPicture(
      device,
      picture,
      pdf,
      pieces.slice(0, 2),
      live,
      async () => null,
    );
    out['pdf pages'] = boards.pages;
  } finally {
    closePicture(device, picture);
  }
}

/** A vector file's pictures: the one at the bottom and a see-through part cut to what it draws. */
async function vectorPictures(
  device: GPUDevice,
  width: number,
  height: number,
  out: Record<string, number>,
) {
  const photo = pictureOf(width, height);
  const photoPicture = pictureOfBytes(device, bytesOf(photo), width, height);
  const a = basePicture(photo, 'image/jpeg');
  const b = await basePictureOfPicture(device, photoPicture, 'image/jpeg');
  closePicture(device, photoPicture);
  out['base differs photo'] =
    a.type === 'picture' && b.type === 'picture' && a.jpeg === b.jpeg
      ? countOff(a.data.data, b.data.data)
      : Number.NaN;
  // A blank canvas of one color: written as that color.
  const [blank, blankContext] = createCanvas(width, height);
  blankContext.fillStyle = '#2a7fc4';
  blankContext.fillRect(0, 0, width, height);
  const blankBitmap = blank.transferToImageBitmap();
  const color = emptyPicture(device, width, height, [
    0x2a / 255,
    0x7f / 255,
    0xc4 / 255,
    1,
  ]);
  const c = basePicture(blankBitmap, 'image/png');
  const d = await basePictureOfPicture(device, color, 'image/png');
  closePicture(device, color);
  out['base differs color'] =
    c.type === 'color' && d.type === 'color' ? countOff(c.rgba, d.rgba) : 1;
  const spot = spotOf(width, height);
  const spotBytes = bytesOf(spot);
  const spotPicture = pictureOfBytes(device, spotBytes, width, height);
  const e = cutPictureOf(spot);
  const f = await cutPictureOfPicture(device, spotPicture);
  closePicture(device, spotPicture);
  out['cut box differs'] =
    e && f
      ? countOff(
          [e.box.x, e.box.y, e.box.width, e.box.height],
          [f.box.x, f.box.y, f.box.width, f.box.height],
        )
      : 1;
  out['cut bytes off'] = e && f ? countOff(e.data().data, f.data().data) : 1;
  out['cut smaller than the picture'] =
    f && f.box.width < width && f.box.height < height ? 1 : 0;
}

/** Bakes, areas, assets and traces from the GPU engine's picture (WP5a). */
export async function parityBake(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  // Floats past 0–1 kept to the bit through a bake, and the asset's way
  // back up to the GPU.
  const floats = brightFloats(width, height);
  const bright = pictureOfFloats(device, width, height, floats);
  try {
    const baked = await cutOutPicture(device, bright);
    if (!baked) throw new Error('The bake drew nothing.');
    const box = {
      x: baked.x,
      y: baked.y,
      width: baked.width,
      height: baked.height,
    };
    const file = await readPixelFile(baked.blob);
    out['bake past white words off'] = wordsOff(
      file.data,
      await floatsOf(device, bright, box),
    );
    out['bake past white box'] =
      box.width < width && box.height < height ? 1 : 0;
    const up = await pictureOfAssetFile(device, baked.blob);
    out['asset words off'] = wordsOff(await floatsOf(device, up), file.data);
    closePicture(device, up);
    // A float mask's alpha, not a level, kept to the bit.
    const alphaFloats = new Float32Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      alphaFloats[i * 4 + 3] = floats[i * 4 + 3] * 0.731;
    }
    const alphaMask = pictureOfFloats(device, width, height, alphaFloats);
    const area = await areaFileOfMask(device, alphaMask);
    closePicture(device, alphaMask);
    if (!area) throw new Error('The area was empty.');
    const read = await readFloatTiff(area.blob);
    out['area float samples'] = read.samples ?? 4;
    out['area float words off'] = wordsOff(
      read.data,
      Float32Array.from(
        { length: width * height },
        (_, p) => alphaFloats[p * 4 + 3],
      ),
    );
    const maskUp = await pictureOfAssetFile(device, area.blob);
    out['asset mask words off'] = wordsOff(
      await floatsOf(device, maskUp),
      alphaFloats,
    );
    closePicture(device, maskUp);
  } finally {
    closePicture(device, bright);
  }
  // The same 8-bit input both ways: the same file, word for word.
  const spot = spotOf(width, height);
  const spotBytes = bytesOf(spot);
  const spotPicture = pictureOfBytes(device, spotBytes, width, height);
  const { canvas: mask, bytes: maskBytes } = maskOf(width, height);
  const maskPicture = pictureOfBytes(device, maskBytes, width, height);
  try {
    const a = await cutOut(spot);
    const b = await cutOutPicture(device, spotPicture);
    out['bake 8-bit box differs'] =
      a && b
        ? countOff([a.x, a.y, a.width, a.height], [b.x, b.y, b.width, b.height])
        : 1;
    out['bake 8-bit words off'] =
      a && b
        ? wordsOff(
            (await readPixelFile(a.blob)).data,
            (await readPixelFile(b.blob)).data,
          )
        : 1;
    // Only what is inside an area: the canvas keeps it in 8 bits, the
    // GPU in floats.
    const inside = keepInside(spot, mask);
    const c = await cutOut(inside);
    inside.close();
    const d = await cutOutPicture(device, spotPicture, maskPicture);
    out['bake inside shown off'] =
      c && d ? await shownCutsApart({ width, height }, c, d) : Number.NaN;
    const e = await areaReportOf(mask);
    const f = await areaFileOfMask(device, maskPicture);
    out['area bounds differ'] =
      e?.bounds && f?.bounds
        ? countOff(
            [e.bounds.x, e.bounds.y, e.bounds.width, e.bounds.height],
            [f.bounds.x, f.bounds.y, f.bounds.width, f.bounds.height],
          )
        : 1;
    out['area 8-bit words off'] =
      e && f
        ? wordsOff(
            (await readPixelFile(e.blob)).data,
            (await readPixelFile(f.blob)).data,
          )
        : 1;
    const clear = emptyPicture(device, width, height);
    out['area empty'] = (await areaFileOfMask(device, clear)) === null ? 1 : 0;
    out['bake empty'] = (await cutOutPicture(device, clear)) === null ? 1 : 0;
    closePicture(device, clear);
  } finally {
    closePicture(device, spotPicture);
    closePicture(device, maskPicture);
  }
  await traces(device, width, height, out);
  return out;
}

/** A trace's bytes: the canvas's for an 8-bit picture, rounded (never dithered) for floats. */
async function traces(
  device: GPUDevice,
  width: number,
  height: number,
  out: Record<string, number>,
) {
  for (const [name, bitmap] of Object.entries({
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  })) {
    const bytes = bytesOf(bitmap);
    const picture = pictureOfBytes(device, bytes, width, height);
    // The 8-bit trace's picture: the bitmap drawn on a canvas.
    const [, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    const canvasBytes = context.getImageData(0, 0, width, height).data;
    out[`trace bytes off ${name}`] = countOff(
      (await traceBytesOfPicture(device, picture)).data,
      canvasBytes,
    );
    closePicture(device, picture);
  }
  // A flat gray between two levels: one color, as rounding makes it (a
  // dither would make two).
  const flat = emptyPicture(device, width, height, [0.4991, 0.4991, 0.4991, 1]);
  const levels = (await traceBytesOfPicture(device, flat)).data;
  closePicture(device, flat);
  const colors = new Set<number>();
  for (let i = 0; i < levels.length; i += 4) colors.add(levels[i]);
  out['trace colors on flat'] = colors.size;
  // Past white and under black: cut to 0–1, rounded.
  const floats = brightFloats(width, height);
  const bright = pictureOfFloats(device, width, height, floats);
  const want = new Uint8ClampedArray(floats.length);
  for (let i = 0; i < floats.length; i++) want[i] = floats[i] * 255;
  out['trace bytes off past white'] = countOff(
    (await traceBytesOfPicture(device, bright)).data,
    want,
  );
  closePicture(device, bright);
}
