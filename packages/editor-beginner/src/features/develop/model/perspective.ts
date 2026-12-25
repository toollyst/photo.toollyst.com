import { heldOwn, LENS_TOOL, setPerspective } from '@photo/doc';
import { findWalls, type LinesProblem, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { triedHeld } from '../../../shared/model/held';

/*
 * The walls of a photo stood up by a press: looked for in it, and written
 * on its lens's sliders, one undo.
 */

type Looking = {
  photoId: string;
  /** Null while they are looked for. */
  problem: LinesProblem | 'same' | null;
};

export const useWalls = create<{ now: Looking | null }>(() => ({ now: null }));

/** Stands the photo's walls up; says so where there are none to go by, the photo as it was. */
export async function standWallsUp(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  if (heldOwn(photo, [LENS_TOOL]).length) {
    triedHeld();
    return;
  }
  const mine: Looking = { photoId, problem: null };
  useWalls.setState({ now: mine });
  const wanted = () => useWalls.getState().now === mine;
  const said = await findWalls(photoId, { wanted }).catch(
    () => ({ problem: 'none' }) as const,
  );
  if (!wanted()) return;
  if ('problem' in said) {
    useWalls.setState({
      now: said.problem === 'gone' ? null : { photoId, problem: said.problem },
    });
    return;
  }
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now, others) => setPerspective(now, said.found, others));
  useWalls.setState({ now: done ? null : { photoId, problem: 'same' } });
}
