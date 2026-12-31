import type { BakePlan, PlayFilm } from '@photo/doc';
import {
  type Painted,
  placementAffine,
  renderEngine,
  type Size,
} from '@photo/engine';

import { frameBmp } from '../../../shared/lib/video-frames';
import { addAsset, forgetAssets } from '../model/assets';

/*
 * A video on a layer with a look (a mask, a style, words with it) without
 * drawing the layer for every picture of it. Where each of its pixels is
 * so much of the video's picture there and so much of its own, two
 * drawings say how much of each: one with a black picture, one with a
 * white. A third, with a picture of patches, tells whether it is so: a
 * layer that blurs or corrects the video isn't, and is drawn whole.
 */

type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** What a look is laid by, in pixels of the frame. */
export type FilmLook = {
  /** What of it is its own, and how much of the video shows, as an alpha. */
  own: ImageBitmap;
  shows: ImageBitmap;
  x: number;
  y: number;
};

/** Patches across and down the picture that tells. */
const PATCHES = [16, 9] as const;
/** As far off as this, of 255 over all of it, it is not made so. */
const OFF = 1.5;

/** A picture of one color, or of patches of many. */
function picture(size: Size, color: string | null): ImageBitmap {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  const [across, down] = color ? [1, 1] : PATCHES;
  const w = size.width / across;
  const h = size.height / down;
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const k = y * across + x;
      context.fillStyle =
        color ??
        `rgb(${(k * 97) % 256} ${(k * 57 + 80) % 256} ${(k * 31 + 160) % 256})`;
      context.fillRect(Math.floor(x * w), Math.floor(y * h), w + 1, h + 1);
    }
  }
  return canvas.transferToImageBitmap();
}

/** The plan with another picture for the video's. */
const withPicture = (
  plan: BakePlan,
  stepId: string,
  asset: string,
): BakePlan => ({
  ...plan,
  draw: plan.draw.map((job) =>
    job.id === stepId
      ? {
          ...job,
          layers: job.layers.map((layer) =>
            layer.kind === 'video'
              ? { ...layer, props: { ...layer.props, asset } }
              : layer,
          ),
        }
      : job,
  ),
});

/** What says a look: the plan, but for which file its video plays and from where. */
export const lookKey = (plan: BakePlan, { stepId }: PlayFilm) => ({
  ...plan,
  draw: plan.draw.map((job) =>
    job.id === stepId
      ? {
          ...job,
          layers: job.layers.map((layer) =>
            layer.kind === 'video'
              ? { ...layer, props: { ...layer.props, ...NO_MOMENT } }
              : layer,
          ),
        }
      : job,
  ),
});

const NO_MOMENT = {
  video: '',
  asset: '',
  inPoint: 0,
  length: 0,
  speed: 100,
  keepsPitch: true,
  volume: 100,
};

/** The pixels of a picture where another is, each channel times its alpha. */
function pixelsIn(painted: Painted, box: Box): Uint8ClampedArray {
  const canvas = new OffscreenCanvas(box.width, box.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(painted.picture, painted.x - box.x, painted.y - box.y);
  const { data } = context.getImageData(0, 0, box.width, box.height);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    if (alpha === 1) continue;
    data[i] *= alpha;
    data[i + 1] *= alpha;
    data[i + 2] *= alpha;
  }
  return data;
}

type Box = { x: number; y: number; width: number; height: number };

/** Lays a picture of the video in its look, on a canvas of its own that is the look's size. */
export class LookLayer {
  private canvas: OffscreenCanvas | null = null;

  constructor(private readonly look: FilmLook) {}

  with(
    shown: CanvasImageSource,
    film: PlayFilm,
    frame: Size,
  ): { picture: OffscreenCanvas; x: number; y: number } | null {
    const { own, shows, x, y } = this.look;
    this.canvas ??= new OffscreenCanvas(own.width, own.height);
    const context = this.canvas.getContext('2d') as Surface | null;
    if (!context) return null;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.clearRect(0, 0, own.width, own.height);
    context.translate(-x, -y);
    context.transform(...placementAffine(film.placement, frame));
    context.imageSmoothingQuality = 'medium';
    context.drawImage(shown, 0, 0, 1, 1);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(shows, 0, 0);
    context.globalCompositeOperation = 'lighter';
    context.drawImage(own, 0, 0);
    return { picture: this.canvas, x, y };
  }

  close() {
    this.look.own.close();
    this.look.shows.close();
  }
}

/** A canvas' pixels from each channel times its alpha. */
function bitmapOf(pixels: Uint8ClampedArray, box: Box): Promise<ImageBitmap> {
  const data = new ImageData(box.width, box.height);
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (!alpha) continue;
    for (let c = 0; c < 3; c++) {
      data.data[i + c] = Math.round((pixels[i + c] * 255) / alpha);
    }
    data.data[i + 3] = alpha;
  }
  return createImageBitmap(data);
}

/**
 * The look of a video's layer, drawn by `plan`, at `to` (the frame's own
 * size when left out); null where what it does to the video is more than
 * to show so much of it.
 */
export async function filmLook(
  photoId: string,
  plan: BakePlan,
  film: PlayFilm,
  frame: Size,
  to?: Size,
): Promise<FilmLook | null> {
  const size = to ?? frame;
  const { placement } = film;
  const side = (share: number, whole: number) =>
    Math.min(4096, Math.max(16, Math.round(Math.abs(share) * whole)));
  const own = {
    width: side(placement.width, frame.width),
    height: side(placement.height, frame.height),
  };
  const patches = picture(own, null);
  const tries = [picture(own, '#000000'), picture(own, '#ffffff'), patches];
  const assets = tries.map((each) => addAsset(frameBmp(each)));
  let drawn: (Painted | null)[] = [];
  try {
    drawn = await Promise.all(
      assets.map((asset) =>
        renderEngine.paint(photoId, withPicture(plan, film.stepId, asset), to),
      ),
    );
    const all = drawn.filter((each) => each !== null);
    if (all.length < 3) return null;
    const x = Math.min(...all.map((each) => each.x));
    const y = Math.min(...all.map((each) => each.y));
    const box: Box = {
      x,
      y,
      width: Math.max(...all.map((each) => each.x + each.picture.width)) - x,
      height: Math.max(...all.map((each) => each.y + each.picture.height)) - y,
    };
    const [dark, light, told] = all.map((each) => pixelsIn(each, box));
    const shows = new Uint8ClampedArray(dark.length);
    const rest = new Uint8ClampedArray(dark.length);
    for (let i = 0; i < dark.length; i += 4) {
      let share = 0;
      for (let c = 0; c < 3; c++) share += light[i + c] - dark[i + c];
      share = Math.max(0, Math.round(share / 3));
      shows[i + 3] = share;
      const alpha = Math.max(0, dark[i + 3] - share);
      rest[i + 3] = alpha;
      for (let c = 0; c < 3; c++) rest[i + c] = Math.min(alpha, dark[i + c]);
    }
    const look: FilmLook = {
      own: await bitmapOf(rest, box),
      shows: await bitmapOf(shows, box),
      x,
      y,
    };
    const made = new LookLayer(look).with(patches, film, size);
    if (made && isLike(made.picture, told)) return look;
    look.own.close();
    look.shows.close();
    return null;
  } finally {
    for (const each of tries) each.close();
    for (const each of drawn) each?.picture.close();
    forgetAssets(assets);
  }
}

function isLike(canvas: OffscreenCanvas, told: Uint8ClampedArray): boolean {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  if (!context) return false;
  const made = context.getImageData(0, 0, width, height).data;
  let off = 0;
  let seen = 0;
  for (let i = 0; i < told.length; i += 4) {
    if (!told[i + 3] && !made[i + 3]) continue;
    seen += 1;
    const alpha = made[i + 3] / 255;
    for (let c = 0; c < 3; c++)
      off += Math.abs(made[i + c] * alpha - told[i + c]);
    off += Math.abs(made[i + 3] - told[i + 3]);
  }
  return !seen || off / seen / 4 < OFF;
}
