import type { BrushArt } from '../../layers/brushes';
import { vectorArt } from '../../vector/drawing';
import { createCanvas } from '../canvas';
import type { StepJob } from '../protocol';
import { cutToDrawn } from '../screen/drawn';

/*
 * Worker only. The made-up pictures the engine's benches and GPU parity
 * comparisons (`bench.ts`, `bench-parts.ts`) work on, and how far apart
 * two results are.
 */

/** The pictures made last, by kind and size: a few, as a parity run reads a size and its half. */
const made = new Map<string, ImageBitmap>();

function kept(key: string, make: () => ImageBitmap): ImageBitmap {
  const known = made.get(key);
  if (known) return known;
  const bitmap = make();
  made.set(key, bitmap);
  if (made.size > 4) {
    const [oldest, picture] = made.entries().next().value ?? [];
    if (oldest !== undefined) made.delete(oldest);
    picture?.close();
  }
  return bitmap;
}

/** A photo-like picture: soft gradients, hard edges and fine grain. */
export function pictureOf(width: number, height: number): ImageBitmap {
  return kept(`photo ${width}x${height}`, () => photoOf(width, height));
}

function photoOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1d3b6e');
  sky.addColorStop(0.55, '#f3c27a');
  sky.addColorStop(1, '#2b2118');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  const sun = context.createRadialGradient(
    width * 0.7,
    height * 0.45,
    0,
    width * 0.7,
    height * 0.45,
    height * 0.4,
  );
  sun.addColorStop(0, 'rgb(255 244 214 / 0.9)');
  sun.addColorStop(1, 'rgb(255 244 214 / 0)');
  context.fillStyle = sun;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#3a5a40';
  for (let i = 0; i < 24; i++) {
    const x = ((i * 0.618) % 1) * width;
    context.fillRect(x, height * 0.6, width / 40, height * 0.4);
  }
  const grain = context.getImageData(0, 0, width, height);
  let seed = 1;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 9) - 4;
    grain.data[i] += n;
    grain.data[i + 1] += n;
    grain.data[i + 2] += n;
  }
  context.putImageData(grain, 0, 0);
  return canvas.transferToImageBitmap();
}

/** The id the benches give another open photo (`otherPhotoOf`). */
export const OTHER_PHOTO = 'bench-other';

/** The id the benches give another layer of the photo (`benchLayerOf`): what an instance draws again, a symbol set copies. */
export const BENCH_LAYER = 'bench-layer';

/**
 * Another layer of the photo drawn alone on a clear picture `width` ×
 * `height` (the photo's size), as the pipeline gives a layer to an
 * instance (`RenderContext.layer`): a see-through rounded box of colors
 * across, a ring and a hard bar, with clear room round them. A new bitmap
 * each time: whoever asks closes it.
 */
export function benchLayerOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(width * 0.2, 0, width * 0.7, 0);
  across.addColorStop(0, '#ff3060');
  across.addColorStop(1, '#2080ff');
  context.fillStyle = across;
  context.globalAlpha = 0.85;
  context.beginPath();
  context.roundRect(
    width * 0.2,
    height * 0.25,
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.06,
  );
  context.fill();
  context.globalAlpha = 1;
  context.lineWidth = Math.max(1, Math.min(width, height) / 50);
  context.strokeStyle = '#102030';
  context.beginPath();
  context.arc(
    width * 0.45,
    height * 0.47,
    Math.min(width, height) * 0.15,
    0,
    Math.PI * 2,
  );
  context.stroke();
  context.fillStyle = '#f0e040';
  context.fillRect(width * 0.25, height * 0.62, width * 0.4, height * 0.04);
  return canvas.transferToImageBitmap();
}

/** The id the benches give a layer of the photo that is shapes alone (`BENCH_CLIPS`): vector artwork. */
export const BENCH_SHAPES = 'bench-shapes';

/** The layers a benched step names by id, as a step carries them (`StepJob.clips`): a star with an outline (`BENCH_SHAPES`). */
export const BENCH_CLIPS: Record<string, StepJob[]> = {
  [BENCH_SHAPES]: [
    {
      id: BENCH_SHAPES,
      enabled: true,
      layers: [
        {
          id: 'star',
          kind: 'shape',
          props: {
            shape: 'star',
            fill: '#f0e040',
            stroke: '#203080',
            strokeWidth: 1.5,
          },
        },
      ],
    },
  ],
};

/** The bench's other layer as a brush, a symbol set or a 3D front draws it (`BENCH_LAYER`, cut as the pipeline's `brushArt` cuts it; `BENCH_SHAPES` as vectors); null for any other id. */
export async function benchArtOf(
  id: string,
  size: { width: number; height: number },
): Promise<BrushArt | null> {
  if (id === BENCH_SHAPES) return vectorArt(BENCH_CLIPS[id], size);
  if (id !== BENCH_LAYER) return null;
  const drawn = benchLayerOf(size.width, size.height);
  try {
    const cut = cutToDrawn(drawn);
    return cut ? { bounds: cut.box, picture: cut.canvas } : null;
  } finally {
    drawn.close();
  }
}

/**
 * Another open photo, for the layers that read one (collage, displace): a
 * different shape and size from the picture `width` × `height` (smaller,
 * taller), diagonal colors and rings, so where it is read shows.
 */
export function otherPhotoOf(width: number, height: number): ImageBitmap {
  return otherDrawn(
    Math.max(1, Math.round(width * 0.55)),
    Math.max(1, Math.round(height * 0.8)),
  );
}

/** The id the benches give another open photo of the photo's own size (`samePhotoOf`). */
export const SAME_PHOTO = 'bench-same';

/** The ids of `count` shots of one scene, each moved a little (`samePhotoOf`'s `shot`): a merge's own shots. */
export const shotIds = (count: number) =>
  Array.from({ length: count }, (_, k) => `${SAME_PHOTO} ${k + 1}`);

/** Which shot `id` is (`shotIds`): 0 for `SAME_PHOTO`, null for another id. */
export function shotOf(id: string): number | null {
  if (id === SAME_PHOTO) return 0;
  const [first, k] = id.split(' ');
  return first === SAME_PHOTO && Number(k) > 0 ? Number(k) : null;
}

/** The id prefix of shots of other sizes (`sizedShotOf`). */
const SIZED_SHOT = 'bench-sized';

/** The ids of `count` shots of the scene, each moved a little and each of another size (`sizedShotOf`). */
export const sizedShotIds = (count: number) =>
  Array.from({ length: count }, (_, k) => `${SIZED_SHOT} ${k + 1}`);

/** Which shot of other sizes `id` is (`sizedShotIds`), from 1; 0 for another id. */
export function sizedShot(id: string): number {
  const [first, k] = id.split(' ');
  return first === SIZED_SHOT && Number(k) > 0 ? Number(k) : 0;
}

/**
 * Shot `id` (`sizedShotIds`) for a picture `width` × `height`: the scene
 * as `samePhotoOf` moves and lights shot k, drawn smaller and of another
 * shape than the picture, each shot its own size (another camera's, or
 * cropped); null for another id. A new bitmap: whoever asks closes it.
 */
export function sizedShotOf(
  id: string,
  width: number,
  height: number,
): ImageBitmap | null {
  const shot = sizedShot(id);
  if (!shot) return null;
  return otherDrawn(
    Math.max(1, Math.round(width * (0.55 + 0.02 * shot))),
    Math.max(1, Math.round(height * (0.8 - 0.01 * shot))),
    shot,
  );
}

/**
 * Another open photo as `otherPhotoOf` draws it, at the picture's own
 * size (shots of one camera to merge); shot `shot` past 0 of the scene
 * moved a few pixels and a little lighter, each its own (not kept).
 */
export function samePhotoOf(
  width: number,
  height: number,
  shot = 0,
): ImageBitmap {
  return otherDrawn(width, height, shot);
}

function otherDrawn(w: number, h: number, shot = 0): ImageBitmap {
  const draw = () => {
    const [canvas, context] = createCanvas(w, h);
    // Shot k: moved up to 6 px each way, lit up to 15 % apart.
    const dx = ((shot * 7) % 13) - 6;
    const dy = ((shot * 5) % 11) - 5;
    context.translate(shot ? dx : 0, shot ? dy : 0);
    context.filter = shot
      ? `brightness(${0.85 + ((shot * 3) % 31) / 100})`
      : 'none';
    const across = context.createLinearGradient(0, 0, w, h);
    across.addColorStop(0, '#d04020');
    across.addColorStop(0.5, '#e0d060');
    across.addColorStop(1, '#2050a0');
    context.fillStyle = across;
    // Past the edges a moved shot shows.
    context.fillRect(-8, -8, w + 16, h + 16);
    context.lineWidth = Math.max(1, w / 60);
    context.strokeStyle = '#102030';
    for (let r = 1; r <= 5; r++) {
      context.beginPath();
      context.arc(w * 0.4, h * 0.55, (Math.min(w, h) * r) / 12, 0, Math.PI * 2);
      context.stroke();
    }
    return canvas.transferToImageBitmap();
  };
  return shot ? draw() : kept(`other ${w}x${h}`, draw);
}

/** A see-through layer for blending: colors across, alpha rising from the middle out. */
export function layerOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, '#ff2050');
  across.addColorStop(0.5, '#30d0a0');
  across.addColorStop(1, '#4060ff');
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  const reach = context.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 2,
  );
  reach.addColorStop(0, 'rgb(0 0 0 / 0.2)');
  reach.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = reach;
  context.fillRect(0, 0, width, height);
  return canvas.transferToImageBitmap();
}

/** The bench's photo cut to a soft oval, clear round it: a cut-out to lay over another picture. */
export function cutOutOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.fillStyle = '#000';
  context.filter = `blur(${Math.max(1, width / 1500)}px)`;
  context.beginPath();
  context.ellipse(
    width / 2,
    height * 0.55,
    width * 0.28,
    height * 0.36,
    0,
    0,
    Math.PI * 2,
  );
  context.fill();
  context.filter = 'none';
  context.globalCompositeOperation = 'source-in';
  context.drawImage(pictureOf(width, height), 0, 0);
  return canvas.transferToImageBitmap();
}

/**
 * The bench's other photo out of focus, covering the whole picture: past
 * its edges, where the blur would fade it to clear and that edge would
 * read as a sharp one (Match focus found nothing to do on it).
 */
export function softOf(
  width: number,
  height: number,
  /** The blur's share of the width, one in this many. */
  share = 400,
): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const sigma = Math.max(1, width / share);
  const past = Math.ceil(sigma * 4);
  context.filter = `blur(${sigma}px)`;
  context.drawImage(
    samePhotoOf(width, height),
    -past,
    -past,
    width + past * 2,
    height + past * 2,
  );
  return canvas.transferToImageBitmap();
}

/** Two pupils of `color`, side by side, painted on `context`. */
function paintEyes(
  context: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
) {
  for (const x of [0.4, 0.6]) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(width * x, height * 0.4, width / 60, 0, Math.PI * 2);
    context.fill();
  }
}

/** The bench's photo with two red pupils in it. */
export function redEyesOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  paintEyes(context, width, height, '#d8232a');
  return canvas.transferToImageBitmap();
}

/** `redEyesOf`, and red clothes over 35 % of the picture, its grain showing through. */
export function redDressOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  context.fillStyle = 'rgb(192 31 46 / 0.9)';
  context.fillRect(width * 0.15, height * 0.5, width * 0.7, height * 0.5);
  paintEyes(context, width, height, '#d8232a');
  return canvas.transferToImageBitmap();
}

/**
 * The bench's photo as dark as fur, with two pupils a flash shines back
 * from; `sky`: and a bright sky over 35 % of it.
 */
export function petEyesOf(
  width: number,
  height: number,
  sky = false,
): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  context.fillStyle = 'rgb(0 0 0 / 0.65)';
  context.fillRect(0, 0, width, height);
  if (sky) {
    context.fillStyle = 'rgb(230 238 250 / 0.9)';
    context.fillRect(0, 0, width, height * 0.35);
  }
  paintEyes(context, width, height, '#d8ffb0');
  return canvas.transferToImageBitmap();
}

/** The bench's photo with a band of pure yellow and one of pure red: more color than a video signal carries. */
export function vividOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  for (const [color, y] of [
    ['#ffff00', 0.2],
    ['#ff0000', 0.7],
  ] as const) {
    context.fillStyle = color;
    context.fillRect(0, height * y, width, height * 0.1);
  }
  return canvas.transferToImageBitmap();
}

/** A mask fading from hidden at the top to shown at the bottom. */
export function fadeMask(width: number, height: number): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const down = context.createLinearGradient(0, 0, 0, height);
  down.addColorStop(0, 'rgb(0 0 0 / 0)');
  down.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = down;
  context.fillRect(0, 0, width, height);
  return canvas;
}

/**
 * The largest difference, in levels of 255, between 8-bit RGBA and a GPU
 * result. A NaN the GPU gives fails it (NaN), wherever it is (RT-47).
 */
export function apart(bytes: Uint8ClampedArray, gpu: Float32Array) {
  for (const v of gpu) if (Number.isNaN(v)) return Number.NaN;
  return bytesApart(bytes, gpu);
}

/**
 * The largest difference, in levels of 255, between 8-bit RGBA and an
 * exact reference in floats. A NaN in `exact` is a value it doesn't hold
 * (`farthest`), not compared.
 */
export function apartFromExact(bytes: Uint8ClampedArray, exact: Float32Array) {
  return bytesApart(bytes, exact);
}

function bytesApart(bytes: Uint8ClampedArray, floats: Float32Array) {
  let max = 0;
  for (let i = 0; i < bytes.length; i++) {
    // Where nothing shows, its color means nothing.
    if (i % 4 !== 3 && bytes[i - (i % 4) + 3] === 0) continue;
    if (Number.isNaN(floats[i])) continue;
    const level = Math.min(255, Math.max(0, floats[i] * 255));
    max = Math.max(max, Math.abs(level - bytes[i]));
  }
  return Math.round(max * 100) / 100;
}

const unit = (v: number) => Math.min(1, Math.max(0, v));

/**
 * How far a layer's GPU result is from its 8-bit one (G3), in levels of
 * 255, as they show: each color times its alpha, and the alpha, the GPU's
 * clipped to 0–1 as 8 bits hold it. The 8-bit result is a premultiplied
 * canvas, so where little shows it holds its straight color only to
 * 255 ÷ (2 × alpha) levels (at an alpha of 1 a color is 0 or 255): what
 * it held is the color times its alpha byte, rounded (the straight color
 * it gives back is that divided and rounded again), so the GPU's color is
 * held by the same alpha byte and the alpha compared on its own. A color
 * rounded to a byte and then held is within a level of the exact one so
 * held, as an opaque one is within half: opaque pixels compare their
 * colors as they are. The largest difference, the mean over every
 * channel and the share more than a level apart; a NaN from the GPU fails
 * it (NaN).
 */
export function layerApart(bytes: Uint8ClampedArray, gpu: Float32Array) {
  let max = 0;
  let sum = 0;
  let over = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (Number.isNaN(gpu[i])) return { max: Number.NaN, mean: 0, over: 1 };
    const a = i - (i % 4) + 3;
    const apart =
      i === a
        ? Math.abs(unit(gpu[a]) * 255 - bytes[a])
        : Math.abs(
            unit(gpu[i]) * bytes[a] - Math.round((bytes[i] * bytes[a]) / 255),
          );
    if (apart > max) max = apart;
    sum += apart;
    if (apart > 1) over++;
  }
  return {
    max: Math.round(max * 100) / 100,
    mean: Math.round((sum / bytes.length) * 1000) / 1000,
    over: over / bytes.length,
  };
}

/**
 * The largest difference between a GPU result and its exact reference, in
 * levels of 255. A NaN in `reference` is a value it doesn't hold (new
 * content made from 8-bit bytes: each side rounds its own floats), not
 * compared; a NaN in `gpu` always fails it (NaN), wherever it is (RT-47).
 */
export function farthest(gpu: Float32Array, reference: Float32Array) {
  let max = 0;
  for (let i = 0; i < gpu.length; i++) {
    if (Number.isNaN(gpu[i])) return Number.NaN;
    if (Number.isNaN(reference[i])) continue;
    max = Math.max(max, Math.abs(gpu[i] - reference[i]) * 255);
  }
  return Math.round(max * 100) / 100;
}

/**
 * The largest difference between two pictures as they show, in levels of
 * 255: colors times their alpha (a pixel barely there may have any color)
 * and the alpha. `a` may be 8-bit RGBA (`b` is then clipped to 0–1 as
 * 8 bits would hold it); `b` is floats, 0–1.
 */
export function shownApart(
  a: Uint8ClampedArray | Float32Array,
  b: Float32Array,
) {
  const bytes = a instanceof Uint8ClampedArray;
  const scale = bytes ? 1 / 255 : 1;
  const level = (v: number) => (bytes ? Math.min(1, Math.max(0, v)) : v);
  let max = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3] * scale;
    const ba = b[i + 3];
    max = Math.max(max, Math.abs(aa - ba));
    for (let c = 0; c < 3; c++) {
      const shown = level(a[i + c] * scale) * aa - level(b[i + c]) * ba;
      max = Math.max(max, Math.abs(shown));
    }
  }
  return Math.round(max * 25500) / 100;
}

/** A picture's 8-bit RGBA, drawn at its own size. */
export function bytesOf(picture: ImageBitmap | OffscreenCanvas) {
  const { width, height } = picture;
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0);
  return context.getImageData(0, 0, width, height).data;
}

/**
 * The largest difference between two masks' alpha, in levels of 255. `a`
 * may be 8-bit RGBA; `b` is floats, 0–1.
 */
export function alphaApart(
  a: Uint8ClampedArray | Float32Array,
  b: Float32Array,
) {
  const scale = a instanceof Uint8ClampedArray ? 1 / 255 : 1;
  let max = 0;
  for (let i = 3; i < a.length; i += 4) {
    max = Math.max(max, Math.abs(a[i] * scale - b[i]));
  }
  return Math.round(max * 25500) / 100;
}
