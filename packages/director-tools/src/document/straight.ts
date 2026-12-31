// A photo asked to make itself straight: by the straighten tool, or by an
// Upright of a Lens correction, which is found once and written as its
// sliders, so what it does can be read and changed after.

import type { EdgesFound, EdgesSaid, LensBy, StandSaid } from '@photo/doc';

import type { NoLines } from './deps';

const WHY: Record<NoLines, string> = {
  none: 'nothing in the photo is long or much enough to go by. If it has walls, look at it and draw along them: `guides` of layer:lens-correction with upright "guided". If it only leans, straighten it by "level", or `from` and `to` along a horizon.',
  apart:
    'no turn and keystones stand up the walls on the left and on the right of the photo both, so it is as it was. Choose the walls to stand up: `guides` of layer:lens-correction along them, with upright "guided".',
  moved:
    'a step after the lens moves the photo, so its lines can’t be placed. Hide the wide angle correction, trim or frame first.',
  gone: 'the photo was closed.',
};

/** Why nothing is done, after "Nothing changed:" or "Not straightened:". */
export const whyNot = (problem: NoLines, by: LensBy): string =>
  problem === 'none' && by === 'level'
    ? 'no line in the photo is long and clear enough to go by. Look at it and give one: `from` and `to` along a horizon or an edge, or `guides` of layer:lens-correction along two walls.'
    : WHY[problem];

/** What there is to say of what was found, or was already so. */
export const TOLD: Record<StandSaid, string> = {
  straight: 'The photo is straight already.',
  uprights:
    'Only its walls stand: what lies level was left, as nothing says how to lay it level without leaning them or cutting too much of the photo.',
  part: 'Its walls stand only part of the way: more would cut too much of the photo ("full" goes on), or is past the end of the sliders.',
};

const EDGES: Record<EdgesSaid, string> = {
  none: 'no face was found. Look at the photo and set `projection` of layer:lens-correction by eye.',
  fine: 'no face is stretched to be seen.',
  corners:
    'a face in a corner stays a little stretched, as lines are kept straight; `projectionKeeps` "faces" and "faces" again takes it back, bending lines near the edges a little.',
};

/** What there is to say of what the faces asked for; empty when nothing. */
export const edgesTold = ({ said, guessed }: EdgesFound): string =>
  [
    said && EDGES[said],
    guessed &&
      'The file doesn’t say how wide its lens is: it was taken for 24 mm.',
  ]
    .filter(Boolean)
    .join(' ');
