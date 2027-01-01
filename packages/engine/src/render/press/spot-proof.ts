import { changeMask, markOver, pressReading } from '../../color/inks';
import {
  inkAmounts,
  layInks,
  plateAlone,
  type SpotInks,
  trapInks,
} from '../../color/spots';
import { applyLut } from '../../core/color/lut';
import type { Size } from '../../core/types';
import { lutTableOf } from '../../layers/lut/table';
import { reportOfBytes } from '../bake';
import { createCanvas } from '../canvas';
import type { OnPress, ProofFile, StepJob } from '../protocol';
import { type LookAsk, lookOf } from '../screen/look';
import { previewScale } from '../screen/previews';
import type { PhotoState } from '../state';
import { inkJobs, inksIn } from './ink-jobs';
import { inksOf, settingsOf } from './press';

/*
 * Worker only. A photo's plates with its inks of their own: the picture
 * printed with the press's four, without them, and how much of each there
 * is, told by drawing the steps once more with each (`ink-jobs.ts`). Made
 * once, then shown, measured and written from.
 */

type Proof = Size & {
  /** What the press's four print (RGBA). */
  pixels: Uint8ClampedArray;
  spots: SpotInks;
  /** How much of each ink (0–255), in their order. */
  amounts: Uint8Array[];
};

const proofs = new Map<string, Proof>();

/** The picture the press's four print of `steps`, and how much of each ink there is. */
async function platesOf(
  photo: PhotoState,
  steps: StepJob[],
  spots: SpotInks,
  ask: LookAsk,
): Promise<Omit<Proof, 'spots'>> {
  const draw = async (jobs: StepJob[]) => {
    const bitmap = await lookOf(photo, jobs, ask);
    const { width, height } = bitmap;
    const [, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return context.getImageData(0, 0, width, height);
  };
  const { data, width, height } = await draw(inkJobs(steps, spots, null));
  const used = inksIn(steps, spots);
  const amounts: Uint8Array[] = [];
  for (let ink = 0; ink < spots.inks.length; ink++) {
    if (!used.includes(ink)) {
      amounts.push(new Uint8Array(width * height));
      continue;
    }
    const white = await draw(inkJobs(steps, spots, ink));
    const gray = await draw(inkJobs(steps, spots, ink, true));
    amounts.push(inkAmounts(white.data, gray.data));
  }
  return { width, height, pixels: data, amounts };
}

/** Lets the inks and the picture of plates go `radius` pixels into each other, in place. */
const trapped = (
  { pixels, width, amounts }: Omit<Proof, 'spots'>,
  spots: SpotInks,
  radius: number,
) =>
  trapInks(
    { pixels, width },
    spots.inks.map(({ solid }, i) => ({ solid, amounts: amounts[i] })),
    radius,
  );

/**
 * What a trap `radius` pixels wide adds to a photo's plates, all of it
 * drawn: how much of each ink, and what of the picture (RGBA, white where
 * nothing is added).
 */
export async function trapOf(
  photo: PhotoState,
  spots: SpotInks,
  radius: number,
): Promise<Omit<Proof, 'spots'>> {
  const plates = await platesOf(photo, photo.jobs, spots, { full: true });
  const was = plates.pixels.slice();
  const had = plates.amounts.map((each) => each.slice());
  trapped(plates, spots, radius);
  const { pixels, amounts } = plates;
  for (let p = 0; p < pixels.length; p += 4) {
    const added = [0, 1, 2].some((c) => pixels[p + c] < was[p + c]);
    if (!added) pixels.fill(255, p, p + 4);
  }
  amounts.forEach((each, i) => {
    for (let p = 0; p < each.length; p++) each[p] -= had[i][p];
  });
  return plates;
}

export async function makeProof(
  key: string,
  photo: PhotoState,
  steps: StepJob[],
  spots: SpotInks,
  /** `trap`: how far inks and what they meet go into each other, in the photo's pixels. */
  { trap = 0, ...ask }: LookAsk & { trap?: number },
): Promise<Size> {
  const plates = await platesOf(photo, steps, spots, ask);
  // On a smaller copy no pixel of it may be left to see.
  const radius = ask.full ? trap : trap * previewScale(photo);
  if (radius >= 0.5 || (ask.full && trap > 0)) {
    trapped(plates, spots, Math.max(1, radius));
  }
  proofs.set(key, { ...plates, spots });
  const { width, height } = plates;
  return { width, height };
}

const proofOf = (key: string) => {
  const proof = proofs.get(key);
  if (!proof) throw new Error('This print is no longer there.');
  return proof;
};

/** Every ink of its own at a pixel, %. */
const moreAt =
  ({ amounts }: Proof) =>
  (p: number) =>
    amounts.reduce((sum, each) => sum + each[p], 0) / 2.55;

/** RGBA pixels on a canvas, scaled smoothly to `to`. */
function pictureOf(
  data: Uint8ClampedArray,
  { width, height }: Size,
  to?: Size,
) {
  const [canvas, context] = createCanvas(width, height);
  context.putImageData(
    new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height),
    0,
    0,
  );
  if (!to || (to.width === width && to.height === height)) {
    return [canvas, context] as const;
  }
  const scaled = createCanvas(to.width, to.height);
  scaled[1].drawImage(canvas, 0, 0, to.width, to.height);
  return scaled;
}

const bitmapOf = (data: Uint8ClampedArray, size: Size) =>
  pictureOf(data, size)[0].transferToImageBitmap();

/** How it looks on paper: what a color view shows of the press's four, with these inks over it; one of them `alone`; or where there is too much ink. */
export async function showProof(
  key: string,
  {
    view,
    inks,
    alone,
    over,
  }: {
    view: string;
    inks: readonly number[];
    alone?: boolean;
    over?: number;
  },
): Promise<ImageBitmap> {
  const proof = proofOf(key);
  const { amounts, spots } = proof;
  if (alone) {
    return bitmapOf(plateAlone(amounts[inks[0]]), proof);
  }
  const pixels = proof.pixels.slice();
  if (over !== undefined) {
    markOver(pixels, await settingsOf(view), over, moreAt(proof));
    return bitmapOf(pixels, proof);
  }
  applyLut(pixels, await lutTableOf(view));
  layInks(
    pixels,
    inks.map((i) => ({ solid: spots.inks[i].solid, amounts: amounts[i] })),
  );
  return bitmapOf(pixels, proof);
}

/** What it comes to, and with `mask` where what the press's four print changes. */
export async function readProof(
  key: string,
  { view, limit, mask }: { view: string; limit: number; mask?: boolean },
): Promise<OnPress> {
  const proof = proofOf(key);
  const settings = await settingsOf(view);
  const { pixels, width, height } = proof;
  return {
    ...pressReading(pixels, settings, limit, moreAt(proof)),
    mask: mask
      ? await reportOfBytes({
          data: changeMask(pixels, settings),
          width,
          height,
        })
      : null,
  };
}

/** The press's four (%) at a place (0–1), then each ink of its own; null where there is nothing. */
export async function proofAt(
  key: string,
  view: string,
  at: { x: number; y: number },
): Promise<number[] | null> {
  const { pixels, amounts, width, height } = proofOf(key);
  const on = (share: number, size: number) =>
    Math.min(size - 1, Math.max(0, Math.floor(share * size)));
  const p = on(at.y, height) * width + on(at.x, width);
  if (!pixels[p * 4 + 3]) return null;
  const [four] = await inksOf(view, [[...pixels.subarray(p * 4, p * 4 + 3)]]);
  return (
    four && [...four, ...amounts.map((each) => Math.round(each[p] / 2.55))]
  );
}

/** It for a file, `size` large when that is given: the picture the press's four print, lossless, and how much of each ink there is. */
export async function proofFile(key: string, size?: Size): Promise<ProofFile> {
  const proof = proofOf(key);
  const to = size ?? { width: proof.width, height: proof.height };
  const [canvas] = pictureOf(proof.pixels, proof, to);
  const amounts = proof.amounts.map((each) => {
    const [, context] = pictureOf(plateAlone(each), proof, to);
    const { data } = context.getImageData(0, 0, to.width, to.height);
    return Uint8Array.from(
      { length: to.width * to.height },
      (_, p) => 255 - data[p * 4],
    );
  });
  const picture = await canvas.convertToBlob({ type: 'image/png' });
  return { ...to, picture, amounts };
}

export const leaveProof = (key: string) => proofs.delete(key);
