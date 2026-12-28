import { jobsOf, type PhotoDocument, stepRefs, stepZone } from '@photo/doc';
import { type KnownAnswers, renderEngine, type Size } from '@photo/engine';

import { answersKnown } from '../model/answers';
import { usePhotoStore } from '../model/store';
import { type NotDrawn, notDrawn, undrawnOf } from './not-drawn';
import {
  type LayerRun,
  type RenderedFile,
  runLayers,
  takeTurn,
} from './render-steps';

/*
 * A photo's picture finished, for files of it: layers that make a file (a
 * size, a watermark, a color space, how it is written) run on the pixels
 * themselves, so what is lossy is done once, however many files there are.
 */

/** A photo in the engine: an open one, or a work drawn apart from the open ones. */
export type FinishedOf = {
  id: string;
  name: string;
  /** Its name in the engine. */
  key: string;
  document: Pick<PhotoDocument, 'steps' | 'groups' | 'layout'>;
  /** What its file is: `keep` writes the same. */
  source: Blob;
  known?: KnownAnswers;
};

export type Finished = {
  /** As large as its layers leave it. */
  size: Size;
  /** The layers that couldn't be drawn: it is without them. */
  missing: NotDrawn[];
  /** The files these layers make of it: one, or one an artboard. */
  files: (steps: LayerRun[]) => Promise<RenderedFile[]>;
};

let made = 0;

/** An open photo's own, as it is now. */
export function finishedOf(photoId: string): FinishedOf {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  return {
    id: photoId,
    name: photo.name,
    key: photoId,
    document: photo,
    source: photo.source.blob,
    known: answersKnown(photoId, photo),
  };
}

/** Finishes a photo and hands it to `use`; it is let go of after. */
export async function withFinished<T>(
  { id: photoId, name, key, document, source, known }: FinishedOf,
  use: (finished: Finished) => Promise<T>,
): Promise<T> {
  // What says how its own file is written is no part of the picture.
  const steps = document.steps.filter((step) => stepZone(step) !== 'export');
  const drawn = { ...document, steps };
  const read = stepRefs(steps);
  for (const id of read) await usePhotoStore.getState().computePhoto(id);
  const id = `made:${++made}`;
  try {
    const { width, height, failed } = await takeTurn(() =>
      renderEngine.openMade(id, key, jobsOf(drawn), known),
    );
    const why = new Map(failed.map((each) => [each.stepId, each.why]));
    return await use({
      size: { width, height },
      missing: [
        ...undrawnOf(drawn, (stepId) => why.get(stepId)).map((each) => ({
          ...each,
          photoId,
          photo: name,
        })),
        ...notDrawn(read),
      ],
      files: (layers) => takeTurn(() => runLayers(id, source, layers)),
    });
  } finally {
    renderEngine.close(id);
  }
}
