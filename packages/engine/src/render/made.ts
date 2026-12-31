import type { ShotsRead } from '../stack/kind';
import { grayOf } from '../stack/panorama';
import { restSource } from './cache';
import { createCanvas, scaledCopy } from './canvas';
import { away } from './merging';
import type { KnownAnswers } from './models/kept-answer';
import type {
  HowFar,
  MadeAs,
  MadeInfo,
  StepFailure,
  StepJob,
} from './protocol';
import { pictureOf } from './screen/look';
import { previewScale } from './screen/previews';
import { openDrawn, sourceOf } from './sources';
import { type PhotoState, photos, STALE } from './state';

/*
 * Worker only. A photo made of another's finished pixels: what a file is
 * exported from, so a size, a watermark and another color space go on the
 * pixels themselves, and are written once; and what several are merged
 * into, each of them made so first.
 */

export async function openMade(
  photoId: string,
  photo: PhotoState,
  steps: StepJob[],
  known?: KnownAnswers,
  { as, quick = false, rest = false }: MadeAs = {},
  tell?: (how: HowFar) => void,
): Promise<MadeInfo> {
  const failures = new Map<string, string>();
  const leftOut: string[] = [];
  const live = () => !photo.dropped && photos.has(photoId);
  let at = '';
  const size = await openDrawn(photoId, photo, async () => {
    const scale = quick ? previewScale(photo) : 1;
    const { bitmap } = await pictureOf(
      photo,
      steps,
      {
        live,
        status: (message) => {
          at = message;
          tell?.({ message });
        },
        progress: (done, total, _left, message = at) => {
          at = message;
          tell?.({ message, done, total });
        },
        check: () => {
          if (!live()) throw STALE;
        },
        failed: (stepId, why) => failures.set(stepId, why),
        leftOut: (ids) => leftOut.push(...ids),
        ...(known
          ? {
              answers: {
                photo,
                size: scale < 1 ? 'copy' : 'full',
                known: () => known,
                used: () => {},
              },
            }
          : {}),
      },
      scale,
    );
    if (!as || (as.width >= bitmap.width && as.height >= bitmap.height)) {
      return bitmap;
    }
    const small = scaledCopy(bitmap, as.width, as.height);
    bitmap.close();
    return small;
  });
  const made = photos.get(photoId);
  if (rest && made) restSource(made);
  const failed: StepFailure[] = [...failures].map(([stepId, why]) => ({
    stepId,
    why,
  }));
  return { ...size, failed, ...(leftOut.length ? { leftOut } : {}) };
}

/** The long side shots are judged at: what they were taken for shows on small copies. */
const JUDGED_SIDE = 800;

/** What photos opened here, in the order they were taken, were taken for, and how light each is. */
export async function readShots(
  ids: readonly string[],
  stops: readonly (number | null)[],
): Promise<ShotsRead> {
  const shots = [];
  for (const [k, id] of ids.entries()) {
    const photo = photos.get(id);
    if (!photo) throw new Error('A photo to merge is gone.');
    const picture = await sourceOf(photo);
    const scale = Math.min(
      1,
      JUDGED_SIDE / Math.max(picture.width, picture.height),
    );
    const width = Math.max(8, Math.round(picture.width * scale));
    const height = Math.max(8, Math.round(picture.height * scale));
    const [, context] = createCanvas(width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    shots.push({ gray: grayOf({ width, height, data }), stops: stops[k] });
  }
  return away({ type: 'judge', shots });
}
