import { jobsOf, type PhotoDocument, stepRefs, stepZone } from '@photo/doc';
import {
  type HowFar,
  type KnownAnswers,
  type MadeAs,
  renderEngine,
  type Size,
} from '@photo/engine';

import { answersKnown } from '../model/answers';
import { usePhotoStore } from '../model/store';
import { type NotDrawn, notDrawn, undrawnOf } from './not-drawn';
import {
  jobsOfSteps,
  type LayerRun,
  type RenderedFile,
  runLayers,
  runsNotDrawn,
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

/** A finished photo in the engine by a name of its own, for layers to be drawn on it or to show it. */
type Opened = Pick<Finished, 'size' | 'missing'> & { id: string };

/** Finishes a photo and opens its pixels, `how` they are wanted; closed by whoever asked. */
async function open(
  { id: photoId, name, key, document, known }: FinishedOf,
  how?: MadeAs,
): Promise<Opened> {
  // What says how its own file is written is no part of the picture.
  const steps = document.steps.filter((step) => stepZone(step) !== 'export');
  const drawn = { ...document, steps };
  const read = stepRefs(steps);
  for (const each of read) await usePhotoStore.getState().computePhoto(each);
  const id = `made:${++made}`;
  try {
    const { width, height, failed } = await takeTurn(() =>
      renderEngine.openMade(id, key, jobsOf(drawn), known, how),
    );
    const why = new Map(failed.map((each) => [each.stepId, each.why]));
    return {
      id,
      size: { width, height },
      missing: [
        ...undrawnOf(drawn, (stepId) => why.get(stepId)).map((each) => ({
          ...each,
          photoId,
          photo: name,
        })),
        ...notDrawn(read),
      ],
    };
  } catch (error) {
    renderEngine.close(id);
    throw error;
  }
}

/** Finishes a photo and hands it to `use`; it is let go of after. */
export async function withFinished<T>(
  of: FinishedOf,
  use: (finished: Finished) => Promise<T>,
): Promise<T> {
  const { id, size, missing } = await open(of);
  try {
    return await use({
      size,
      missing,
      files: (layers) => takeTurn(() => runLayers(id, of.source, layers)),
    });
  } finally {
    renderEngine.close(id);
  }
}

/** A finished photo held for pages that show it (their image layers name `key`), until it is let go of. */
export type HeldPhoto = Pick<Finished, 'size' | 'missing'> & {
  key: string;
  letGo: () => void;
};

/** Finishes a photo and holds it, no larger than it is shown (`as`): its original isn't held with it. */
export async function holdFinished(
  of: FinishedOf,
  how?: MadeAs,
): Promise<HeldPhoto> {
  const { id, size, missing } = await open(of, how);
  return { key: id, size, missing, letGo: () => renderEngine.close(id) };
}

/** Held photos drawn into another by one layer, held too, and which of them it found no place for. */
export type HeldMerge = Pick<HeldPhoto, 'key' | 'size' | 'letGo'> & {
  leftOut: string[];
};

/**
 * Draws a layer on a held photo, `step` naming the others it reads by
 * their keys, and holds what comes of it. `onFar` hears how far it is.
 * Throws why it couldn't be drawn, and once it is stopped.
 */
export async function holdMerged(
  on: string,
  step: LayerRun,
  {
    signal,
    onFar,
  }: { signal?: AbortSignal; onFar?: (how: HowFar) => void } = {},
): Promise<HeldMerge> {
  const id = `merged:${++made}`;
  const letGo = () => renderEngine.close(id);
  try {
    const { width, height, failed, leftOut } = await takeTurn(async () => {
      signal?.throwIfAborted();
      signal?.addEventListener('abort', letGo, { once: true });
      const jobs = jobsOfSteps(id, [step]);
      return renderEngine.openMade(id, on, jobs, undefined, undefined, onFar);
    });
    signal?.throwIfAborted();
    if (failed.length) throw new Error(failed[0].why);
    return { key: id, size: { width, height }, leftOut: leftOut ?? [], letGo };
  } catch (error) {
    letGo();
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener('abort', letGo);
  }
}

/** A page drawn: its picture, and the files made of its very pixels. */
export type DrawnPage = Pick<Finished, 'missing' | 'files'> & {
  /** Its pixels, no longer than `side`; the caller's to close. */
  picture: (side?: number) => Promise<ImageBitmap>;
};

/** Draws layers on `paper` (a file as large as the page) and hands the page to `use`; it is let go of after. */
export async function withPage<T>(
  paper: Blob,
  steps: LayerRun[],
  use: (page: DrawnPage) => Promise<T>,
): Promise<T> {
  const blank = `paper:${++made}`;
  const id = `page:${made}`;
  try {
    void renderEngine.open(blank, paper);
    const jobs = jobsOfSteps(id, steps);
    const { failed } = await takeTurn(() =>
      renderEngine.openMade(id, blank, jobs),
    );
    return await use({
      missing: runsNotDrawn(
        id,
        steps,
        new Map(failed.map(({ stepId, why }) => [stepId, why])),
      ),
      picture: (maxSide) => renderEngine.frame(id, 'source', { maxSide }),
      files: (layers) => takeTurn(() => runLayers(id, paper, layers)),
    });
  } finally {
    renderEngine.close(id);
    renderEngine.close(blank);
  }
}
