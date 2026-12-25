import type { FlowProblem, NoState } from '@photo/doc';

// The photo as it was at another moment (as opened, a snapshot, an entry of
// the history), for whoever paints it back or looks at it: why it can't be
// drawn, and what of it isn't as it was.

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
