import { scaledCopy } from './canvas';
import type { KnownAnswers } from './kept-answer';
import { pictureOf } from './look';
import { previewScale } from './previews';
import type { MadeAs, MadeInfo, StepFailure, StepJob } from './protocol';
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
  { as, quick = false }: MadeAs = {},
): Promise<MadeInfo> {
  const failures = new Map<string, string>();
  const size = await openDrawn(photoId, photo, async () => {
    const scale = quick ? previewScale(photo) : 1;
    const { bitmap } = await pictureOf(
      photo,
      steps,
      {
        live: () => !photo.dropped,
        status: () => {},
        failed: (stepId, why) => failures.set(stepId, why),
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
  const failed: StepFailure[] = [...failures].map(([stepId, why]) => ({
    stepId,
    why,
  }));
  return { ...size, failed };
}
