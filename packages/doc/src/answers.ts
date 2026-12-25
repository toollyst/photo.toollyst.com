import type { ModelPictures } from '@photo/engine';

import type { PhotoDocument } from './document';
import { type Snapshot, snapshotLayers } from './snapshot';

/*
 * What models drew for a photo's layers, by the keys the engine keeps those
 * pictures under: minutes of work the app keeps with its own files (a
 * work's folder, a project file), so a photo opened again goes on as it
 * was left. The document names none of them (a key is of the pixels a
 * layer was given), so this list says which are still used: for each step
 * of the document, and of each snapshot, the last ones it was finished
 * with. Whatever is on no list goes.
 */

/** By step id. */
export type StepAnswers = Readonly<Record<string, ModelPictures>>;

export type PhotoAnswers = {
  /** The document's as it is now. */
  document: StepAnswers;
  /** Each snapshot's, by its id. */
  snapshots: Readonly<Record<string, StepAnswers>>;
};

export const NO_ANSWERS: PhotoAnswers = { document: {}, snapshots: {} };

/** `answers` of steps that are there alone; of none that are gone. */
function ofSteps(answers: StepAnswers, steps: readonly { id: string }[]) {
  const ids = new Set(steps.map(({ id }) => id));
  return Object.fromEntries(
    Object.entries(answers).filter(([id]) => ids.has(id)),
  );
}

/** The list with only what the photo still has: its steps, its snapshots and theirs. */
export function answersIn(
  photo: Pick<PhotoDocument, 'steps'> & { snapshots?: readonly Snapshot[] },
  answers: PhotoAnswers,
): PhotoAnswers {
  // Snapshots not read yet are as they were kept.
  const { snapshots } = photo;
  return {
    document: ofSteps(answers.document, photo.steps),
    snapshots: snapshots
      ? Object.fromEntries(
          snapshots.flatMap(({ id }) => {
            const known = answers.snapshots[id];
            if (!known) return [];
            const { steps } = snapshotLayers(snapshots, id) ?? { steps: [] };
            const left = ofSteps(known, steps);
            return Object.keys(left).length ? [[id, left]] : [];
          }),
        )
      : answers.snapshots,
  };
}

/** `answers` with what the document's steps were finished with just now; a step not told of keeps its last. */
export function answered(
  answers: PhotoAnswers,
  now: StepAnswers,
): PhotoAnswers {
  const document = { ...answers.document };
  let changed = false;
  for (const [id, pictures] of Object.entries(now)) {
    const next = { ...document[id], ...pictures };
    const last = document[id];
    if (last?.full === next.full && last?.copy === next.copy) continue;
    document[id] = next;
    changed = true;
  }
  return changed ? { ...answers, document } : answers;
}

/** Every picture on the list, once. */
export const answerKeys = ({ document, snapshots }: PhotoAnswers): string[] => [
  ...new Set(
    [document, ...Object.values(snapshots)]
      .flatMap((steps) => Object.values(steps))
      .flatMap(({ full, copy }) => [full, copy])
      .filter((key) => key !== undefined),
  ),
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A key as the engine makes them: a file's name, and nothing that leads out of its folder. */
export const isAnswerKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w.-]{1,200}$/.test(value);

function readSteps(raw: unknown): StepAnswers {
  if (!isObject(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, pictures]) => {
      if (!isObject(pictures)) return [];
      const { full, copy } = pictures;
      const read = {
        ...(isAnswerKey(full) ? { full } : {}),
        ...(isAnswerKey(copy) ? { copy } : {}),
      };
      return Object.keys(read).length ? [[id, read]] : [];
    }),
  );
}

/** A list as it was kept; what of it doesn't read is left out. */
export function readAnswers(raw: unknown): PhotoAnswers {
  if (!isObject(raw)) return NO_ANSWERS;
  return {
    document: readSteps(raw.document),
    snapshots: isObject(raw.snapshots)
      ? Object.fromEntries(
          Object.entries(raw.snapshots)
            .map(([id, steps]) => [id, readSteps(steps)] as const)
            .filter(([, steps]) => Object.keys(steps).length),
        )
      : {},
  };
}
