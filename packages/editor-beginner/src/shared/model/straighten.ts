import {
  foundBy,
  heldOwn,
  isStepLocked,
  LENS_TOOL,
  type LensBy,
  ownStep,
  type PhotoDocument,
  type StandSaid,
  type Step,
  setPerspective,
} from '@photo/doc';
import {
  findPerspective,
  type LinesProblem,
  usePhotoStore,
} from '@photo/editor';
import { create } from 'zustand';

import { triedHeld } from './held';

/*
 * A photo made straight by a press: what is built in it looked for, and
 * written on its lens's sliders (or on those of `lens`, one of its Lens
 * corrections), one undo. Only the last press is: another one, or the photo
 * closed, and what the one before finds is dropped.
 */

export type Straightening = {
  photoId: string;
  lens?: string;
  by: LensBy;
  /** Null while it is looked for; `done` when there is no more to say than what is seen. */
  said: LinesProblem | StandSaid | 'done' | 'held' | null;
  /** The lens correction it is said of, as it was then: moved since, by hand or by an undo, it is said no more. */
  of?: Step;
};

export const useStraightening = create<{ now: Straightening | null }>(() => ({
  now: null,
}));

/** The photo's own Lens correction, or `lens`. */
export const lensNow = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  lens?: string,
): Step | undefined =>
  lens === undefined
    ? ownStep(photo, LENS_TOOL)
    : photo.steps.find(({ id }) => id === lens);

export async function straightenBy(photoId: string, by: LensBy, lens?: string) {
  const { photos, edit } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return;
  const mine: Straightening = { photoId, lens, by, said: null };
  const step = lensNow(photo, lens);
  if (
    lens === undefined
      ? heldOwn(photo, [LENS_TOOL]).length
      : !step?.enabled || isStepLocked(photo, step)
  ) {
    triedHeld();
    useStraightening.setState({
      now: lens === undefined ? null : { ...mine, said: 'held', of: step },
    });
    return;
  }
  useStraightening.setState({ now: mine });
  const wanted = () => useStraightening.getState().now === mine;
  const answer = await findPerspective(photoId, by, { lens, wanted }).catch(
    () => ({ problem: 'none' }) as const,
  );
  if (!wanted()) return;
  let said: Straightening['said'];
  if ('problem' in answer) said = answer.problem;
  else {
    const { perspective, changes } = answer.found;
    said = answer.found.said ?? 'done';
    if (changes) {
      edit(photoId, (now, others) =>
        foundBy(
          setPerspective(now, perspective, others, lens),
          lens === undefined ? { find: 'perspective', by } : null,
        ),
      );
    }
  }
  const after = usePhotoStore.getState().photos[photoId];
  useStraightening.setState({
    now: after ? { ...mine, said, of: lensNow(after, lens) } : null,
  });
}
