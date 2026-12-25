import type { ToolContext } from '@photo/director-mcp';
import {
  type FlowProblem,
  type HistoryState,
  type NoState,
  openedLayers,
  type PhotoDocument,
  snapshotLayers,
  statePicture,
  wayOf,
} from '@photo/doc';

import type { Library, PhotoHistory, PhotoView } from './deps';

// The photo as it was at another moment (as opened, a snapshot, an entry of
// the history), for whoever paints it back or looks at it: what it was, why
// it can't be drawn, and what of it isn't as it was.

const WHY: Record<NoState | 'unkept', string> = {
  moved:
    'The layers of that moment can’t be put where they were: the photo was bent since (a lens, corners straightened, a trim).',
  judged:
    'A trim, a frame or a lens that looks at the photo to place it would see another picture there, so the two wouldn’t lie on each other.',
  unkept:
    'A model drew part of it, and what it drew isn’t kept: only going back to that moment would run it again.',
};

export const stateProblem = (why: NoState | 'unkept') => WHY[why];

/** Why a history brush has nothing to paint. */
export const paintProblem = (problem: FlowProblem) =>
  problem.problem === 'no-state'
    ? stateProblem(problem.why)
    : 'There is nothing to paint back.';

export const SMOOTHED =
  'The photo was enlarged by a model since, over other pixels than that moment’s: what was painted is enlarged smoothly, without its detail.';

/** What a photo was before is read from. */
export type MomentDeps = Pick<PhotoHistory, 'photoHistory'> &
  Pick<Library, 'snapshots'>;

/** The layers at a moment by its id: null as it was opened. */
function layersAt(
  deps: MomentDeps,
  context: ToolContext,
  photoId: string,
  moment: string,
): HistoryState {
  if (moment === 'opened') return null;
  const taken = snapshotLayers(deps.snapshots(context, photoId), moment);
  if (taken) return taken;
  const history = deps.photoHistory(context, photoId);
  const entry = [
    ...wayOf(history),
    ...history.left.flatMap(({ entries }) => entries),
  ].find(({ id }) => id === moment);
  if (!entry) {
    throw new Error(
      `There is no ${moment} to show: "opened", a snapshotId (snapshots) or an entryId (history).`,
    );
  }
  return entry.after;
}

/** The photo as it was at a moment, on the canvas as it is now: what the person's Compare shows. */
export function photoBefore(
  deps: MomentDeps,
  context: ToolContext,
  photo: PhotoView,
  moment: string,
): PhotoDocument {
  const state = statePicture(
    photo.document,
    layersAt(deps, context, photo.id, moment),
    {
      source: { width: photo.width, height: photo.height },
      use: 'compare',
      opened: openedLayers(deps.snapshots(context, photo.id)),
    },
  );
  if ('why' in state) throw new Error(stateProblem(state.why));
  return { ...photo.document, ...state.document };
}
