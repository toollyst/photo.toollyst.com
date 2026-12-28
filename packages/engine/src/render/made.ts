import type { KnownAnswers } from './kept-answer';
import { pictureOf } from './look';
import type { MadeInfo, StepFailure, StepJob } from './protocol';
import { openDrawn } from './sources';
import type { PhotoState } from './state';

/*
 * Worker only. A photo made of another's finished pixels: what a file is
 * exported from, so a size, a watermark and another color space go on the
 * pixels themselves, and are written once.
 */

export async function openMade(
  photoId: string,
  photo: PhotoState,
  steps: StepJob[],
  known?: KnownAnswers,
): Promise<MadeInfo> {
  const failures = new Map<string, string>();
  const size = await openDrawn(photoId, photo, async () => {
    const { bitmap } = await pictureOf(photo, steps, {
      live: () => !photo.dropped,
      status: () => {},
      failed: (stepId, why) => failures.set(stepId, why),
      ...(known
        ? {
            answers: {
              photo,
              size: 'full',
              known: () => known,
              used: () => {},
            },
          }
        : {}),
    });
    return bitmap;
  });
  const failed: StepFailure[] = [...failures].map(([stepId, why]) => ({
    stepId,
    why,
  }));
  return { ...size, failed };
}
