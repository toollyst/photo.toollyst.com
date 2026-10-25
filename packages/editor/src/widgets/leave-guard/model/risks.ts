import {
  editedSinceOpen,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { worksKept } from '../../../entities/work';
import { useProposalStore } from '../../../features/proposal';
import { useWorkSaving, workPending } from '../../../features/works';
import { leaveHolds } from '../../../shared/lib/leave-holds';

/**
 * What leaving could lose:
 * - `not-kept`: Recent is off, and the photo was edited here.
 * - `save-failed`: its latest edits couldn't be kept in Recent.
 * - `saving`: its edits are still being kept.
 * - `pick-again`: kept, but this device can't find the photo itself again
 *   (pasted, or a browser that keeps no file handles), and it was edited.
 * - `proposal`: an agent's changes wait to be accepted or discarded.
 * - `busy`: an export or a merge the person started still runs.
 */
export type LeaveRisk =
  | 'not-kept'
  | 'save-failed'
  | 'saving'
  | 'pick-again'
  | 'proposal'
  | 'busy';

/**
 * What going Home from the photo would lose: only what Home can't show
 * again. The photo stays open in this window meanwhile (Forward shows it),
 * so a save that still runs, an export or a proposal goes on. Null when
 * nothing.
 */
export function homeLeaveRisk(photoId: string): LeaveRisk | null {
  if (!usePhotoStore.getState().photos[photoId]) return null;
  if (!worksKept()) return editedSinceOpen(photoId) ? 'not-kept' : null;
  return useWorkSaving.getState().state[photoId] === 'error'
    ? 'save-failed'
    : null;
}

/** The device can't find the photo again by itself: it would be picked again. */
function pickedAgain(photoId: string) {
  const origin = photoOrigin(photoId);
  return origin === null || (origin.kind === 'file' && origin.ref === null);
}

/** A risk, and the photo it is about (none for an export that runs). */
export type CloseRisk = { risk: LeaveRisk; photoId: string | null };

/**
 * What closing the window (or reloading it) would lose, photo by photo,
 * most at stake first: once each. Empty when nothing.
 */
export function closeRiskPhotos(): CloseRisk[] {
  const found: CloseRisk[] = [];
  const add = (risk: LeaveRisk, photoId: string | null) => {
    if (!found.some((each) => each.risk === risk)) {
      found.push({ risk, photoId });
    }
  };
  const kept = worksKept();
  const { proposals } = useProposalStore.getState();
  for (const photoId of Object.keys(usePhotoStore.getState().photos)) {
    const home = homeLeaveRisk(photoId);
    if (home) add(home, photoId);
    if (proposals[photoId]) add('proposal', photoId);
    if (!kept) continue;
    if (workPending(photoId)) add('saving', photoId);
    if (editedSinceOpen(photoId) && pickedAgain(photoId)) {
      add('pick-again', photoId);
    }
  }
  if (leaveHolds().length) add('busy', null);
  return found.sort((a, b) => STAKES.indexOf(a.risk) - STAKES.indexOf(b.risk));
}

/** What is lost the most, first: edits, then a proposal, then the rest. */
const STAKES: LeaveRisk[] = [
  'not-kept',
  'save-failed',
  'saving',
  'proposal',
  'busy',
  'pick-again',
];

/**
 * What closing the window (or reloading it) would lose, over every open
 * photo; empty when nothing.
 */
export const closeRisks = (): LeaveRisk[] =>
  closeRiskPhotos().map(({ risk }) => risk);
