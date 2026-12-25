import type { AnswerJob, AreaAnswer, AreaAsk } from '../selection/answers';
import { underOf } from './bake';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { cachedDepth } from './depth';
import { cachedObjectAt, lookedAtForThings, passedObjectAt } from './objects';
import { cachedPeople } from './people';
import { drawOnClear } from './pipeline';
import type { SampledJob, StepJob } from './protocol';
import { colorAt } from './select-color';
import type { PhotoState, Work } from './state';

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

async function answered(
  picture: ImageBitmap,
  ask: AreaAsk,
  passing: boolean,
  status: Work['status'],
): Promise<AreaAnswer> {
  switch (ask.kind) {
    case 'object':
      return {
        kind: 'object',
        answers: await (passing ? passedObjectAt : cachedObjectAt)(
          picture,
          ask.at,
          status,
        ),
      };
    case 'things':
      await lookedAtForThings(picture, status);
      return { kind: 'things' };
    case 'people':
      return { kind: 'people', ...(await cachedPeople(picture, status)) };
    case 'depth':
      return { kind: 'depth', map: await cachedDepth(picture, status) };
    case 'pixels':
      return pixelsOf(picture);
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

/** What the photo says; `passing`, only on the way to a press: the thing at each point passed is not remembered. */
export function areaAnswer(
  photo: PhotoState,
  { ask, look, shown }: AnswerJob,
  passing: boolean,
  status: Work['status'],
): Promise<AreaAnswer> {
  const work: Work = { live: () => !photo.dropped, status };
  return lookedAt(photo, look, shown, work, (picture) =>
    answered(picture, ask, passing, status),
  );
}

/** What of an answer is handed over, not copied: what nothing here keeps. */
export function handedOver(answer: AreaAnswer): Transferable[] {
  return answer.kind === 'pixels' ? [answer.data.buffer] : [];
}
