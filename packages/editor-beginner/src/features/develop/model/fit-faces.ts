import { heldOwn, LENS_TOOL, ownStep, type Step, setEdges } from '@photo/doc';
import { edgesWords, findPhotoEdges, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { triedHeld } from '../../../shared/model/tools/held';

/*
 * What a wide lens stretched taken back as far as the faces in the photo
 * ask for, by a press: one undo. Only the last press is: another photo's,
 * or this one closed, and what the one before finds is dropped.
 */

type Fitting = {
  photoId: string;
  /** Null while faces are looked for; empty when there is no more to say than what is seen. */
  said: string | null;
  /** The lens it is said of, as it was then: moved since, by hand or by an undo, it is said no more. */
  of?: Step;
};

export const useFitting = create<{ now: Fitting | null }>(() => ({
  now: null,
}));

const lensOf = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo && ownStep(photo, LENS_TOOL);
};

export async function fitFaces(photoId: string) {
  const { photos, edit } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return;
  if (heldOwn(photo, [LENS_TOOL]).length) {
    triedHeld();
    return;
  }
  const mine: Fitting = { photoId, said: null };
  useFitting.setState({ now: mine });
  const isMine = () => useFitting.getState().now === mine;
  const found = await findPhotoEdges(photoId).catch(() => 'failed' as const);
  if (!isMine()) return;
  if (!found) {
    useFitting.setState({ now: null });
    return;
  }
  if (found !== 'failed' && found.projection !== null) {
    const { projection } = found;
    edit(photoId, (now, others) => setEdges(now, projection, others));
  }
  const said =
    found === 'failed'
      ? edgesWords({ projection: null, said: 'failed' })
      : edgesWords(found);
  useFitting.setState({
    now: { ...mine, said: said ?? '', of: lensOf(photoId) },
  });
}
