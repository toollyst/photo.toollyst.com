import { type Homography, invertHomography } from '../../core/place/placement';
import { SAME_PLACE } from '../../layers/canvas-map';
import type {
  AnswerJob,
  AnswerTo,
  AreaAnswer,
  AreaAsk,
} from '../../selection/answers';
import { type DepthMap, depthOn } from '../../selection/depth';
import { colorAsked, isOfColor } from '../../selection/named/color';
import { inEnglish } from '../../selection/named/korean';
import { thingsSeen } from '../../selection/objects';
import { onUnder, underOf } from '../bake';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { noiseIn } from '../mask/area-edge';
import { colorAt } from '../mask/select-color';
import { noiseSeen } from '../noise';
import { drawOnClear } from '../pipeline';
import type { SampledJob, StepJob } from '../protocol';
import { photoSideOf, sceneUnder } from '../scene';
import { sourceOf } from '../sources';
import type { PhotoState, Work } from '../state';
import { cachedWords, lineStrip } from '../words';
import { type Asker, answeringOf, askerFor, selecting } from './answering';
import { cachedDepth, depthSize } from './depth';
import { pixelsHash } from './model-pictures';
import { namedIn } from './named';
import {
  cachedObjectAt,
  cachedObjectMask,
  cachedObjectUnder,
  lookedAtForThings,
  type ObjectMask,
  passedObjectAt,
} from './objects';
import { cachedPeople } from './people';

/*
 * Worker only. What a picture says of a place on it before anything is
 * selected there (the `answer` request, `selection/answers.ts`): asked of
 * the picture a selection there would look at, and remembered as its is,
 * so what is painted before a press is what the press selects, and the
 * model that looked for one has looked for the other.
 */

/** Runs `use` on what is looked at: steps' result, a layer drawn alone, or all that shows. */
async function lookedAt<T>(
  photo: PhotoState,
  look: SampledJob,
  shown: StepJob[],
  work: Work,
  use: (pixels: ImageBitmap) => Promise<T>,
): Promise<T> {
  const { node, owned } = await underOf(photo, look.under ?? shown, work);
  try {
    return await reading([node.bitmap], async () => {
      if (!look.jobs) return use(node.bitmap);
      const alone = await drawOnClear(look.jobs, node.bitmap, work, 1);
      try {
        return await use(alone);
      } finally {
        alone.close();
      }
    });
  } finally {
    if (owned) node.bitmap.close();
  }
}

/** Rows read off a picture at a time. */
const BAND = 512;

/** A picture's straight RGBA bytes, on a canvas a band of it high. */
function pixelsOf(picture: ImageBitmap): AreaAnswer {
  const { width, height } = picture;
  const data = new Uint8ClampedArray(width * height * 4);
  const [, context] = createCanvas(width, Math.min(BAND, height));
  for (let top = 0; top < height; top += BAND) {
    const rows = Math.min(BAND, height - top);
    context.globalCompositeOperation = 'copy';
    context.drawImage(picture, 0, -top);
    data.set(context.getImageData(0, 0, width, rows).data, top * width * 4);
  }
  return { kind: 'pixels', width, height, data };
}

/** What of a picture is in a view, on a mask's grid. */
function viewPixels(
  picture: ImageBitmap,
  { view, width, height }: ObjectMask,
): Uint8ClampedArray {
  const [, context] = createCanvas(width, height);
  context.imageSmoothingQuality = 'high';
  const [across, down] = [width / view.width, height / view.height];
  context.drawImage(picture, -view.x * across, -view.y * down, across, down);
  return context.getImageData(0, 0, width, height).data;
}

async function answered(
  picture: ImageBitmap,
  ask: AreaAsk,
  passing: boolean,
  status: Work['status'],
  asker?: Asker,
): Promise<AreaAnswer> {
  switch (ask.kind) {
    case 'object':
      return {
        kind: 'object',
        answers: ask.under
          ? await cachedObjectUnder(picture, ask.under, status, asker)
          : passing
            ? await passedObjectAt(picture, ask.at, status)
            : await cachedObjectAt(picture, ask.at, status, asker),
      };
    case 'things':
      await lookedAtForThings(picture, status);
      // What is pressed next is kept by the picture's name: known by then.
      await pixelsHash(picture);
      return { kind: 'things' };
    case 'people':
      return {
        kind: 'people',
        ...(await cachedPeople(picture, status, asker)),
      };
    case 'depth':
      return { kind: 'depth', map: await cachedDepth(picture, status, asker) };
    case 'pixels':
      return pixelsOf(picture);
    case 'noise':
      return { kind: 'noise', noise: await noiseIn(picture) };
    case 'named':
      return {
        kind: 'named',
        things: await namedIn(picture, ask.words, status, asker),
        color: colorAsked(inEnglish(ask.words) ?? ask.words),
      };
    case 'outline': {
      const { boxes, at, color } = ask;
      const seen = thingsSeen(boxes, picture)[at];
      if (!seen) return { kind: 'outline', is: false };
      const { box, view } = seen;
      const mask = await cachedObjectMask(
        picture,
        box,
        undefined,
        status,
        asker,
        view,
      );
      return {
        kind: 'outline',
        is: !color || !!isOfColor(color, viewPixels(picture, mask), mask.data),
      };
    }
    case 'words':
      return {
        kind: 'words',
        width: picture.width,
        height: picture.height,
        lines: await cachedWords(picture, status),
      };
    case 'strip':
      return {
        kind: 'strip',
        strip: lineStrip(picture, ask.line, ask.high, ask.most),
      };
    case 'color': {
      const { width, height } = picture;
      const x = Math.min(width - 1, Math.max(0, Math.floor(ask.x * width)));
      const y = Math.min(height - 1, Math.max(0, Math.floor(ask.y * height)));
      const [, context] = createCanvas(1, 1);
      context.drawImage(picture, x, y, 1, 1, 0, 0, 1, 1);
      const { data } = context.getImageData(0, 0, 1, 1);
      return { kind: 'color', color: colorAt(data, 1, 1, 0, 0) };
    }
  }
}

/**
 * How far things are on what `jobs` leave, as a blur by depth over them
 * asks: of the photo itself, read where they put it. Null when they may
 * show another scene.
 */
async function sceneDepth(
  photo: PhotoState,
  jobs: StepJob[],
  work: Work,
  asker: Asker,
): Promise<DepthMap | null> {
  await sourceOf(photo);
  const found = photo.size && sceneUnder(jobs, jobs.length, photo.size);
  const back = found && invertHomography(found.map);
  if (!found || !back) return null;
  const map = await onUnder(
    photo,
    jobs.slice(0, photoSideOf(jobs)),
    work,
    (picture) =>
      cachedDepth(picture, work.status, { ...asker, look: { saw: 'photo' } }),
  );
  return isSamePlace(back)
    ? map
    : depthOn(map, back, depthSize(found.size.width, found.size.height));
}

/** Whether a map leaves every place where it is. */
const isSamePlace = (map: Homography) =>
  map.every((n, i) => Math.abs(n - SAME_PLACE[i]) < 1e-9);

/** What the photo says; `passing`, only on the way to a press: the thing at each point passed is not remembered. */
export async function areaAnswer(
  photo: PhotoState,
  { ask, look, shown }: AnswerJob,
  passing: boolean,
  status: Work['status'],
): Promise<AreaAnswer> {
  const work: Work = {
    live: () => !photo.dropped,
    status,
    // What is drawn to be looked at is drawn with what the photo has of it.
    answers: answeringOf(photo),
  };
  // One asked before there is a layer for it is kept for the layer it makes.
  const asker =
    ask.kind === 'depth' && (ask.scene || ask.step)
      ? askerFor(photo, ask.step ?? '')
      : selecting(photo);
  if (ask.kind === 'depth' && ask.scene && !look.jobs) {
    const map = await sceneDepth(photo, look.under ?? shown, work, asker);
    if (map) return { kind: 'depth', map };
  }
  const says = () =>
    lookedAt(photo, look, shown, work, (picture) =>
      answered(picture, ask, passing, status, asker),
    );
  if (ask.kind !== 'noise') return says();
  // Kept, and as a selection's edge is found with it.
  const read = async () => ((await says()) as AnswerTo<'noise'>).noise;
  const { from } = ask;
  return {
    kind: 'noise',
    noise: await noiseSeen(photo, { from, look, shown }, work, read),
  };
}

/** What of an answer is handed over, not copied: what nothing here keeps. */
export function handedOver(answer: AreaAnswer): Transferable[] {
  return answer.kind === 'pixels' ? [answer.data.buffer] : [];
}
