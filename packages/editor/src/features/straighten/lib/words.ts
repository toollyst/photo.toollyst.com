import type { EdgesFound, LensBy, StandSaid } from '@photo/doc';

import { msg } from '../../../shared/i18n';
import type { LinesProblem } from '../model/find-lines';

const WORDS: Record<Exclude<LinesProblem, 'gone'> | StandSaid, string> = {
  none: msg(
    'Nothing in the photo is long enough to go by, so it is as it was. Draw lines along its walls, or level it with Auto level in the crop.',
  ),
  apart: msg(
    'These values can’t stand all of its walls up, so the photo is as it was. Draw lines to choose which to stand up.',
  ),
  moved: msg(
    'Something done after the lens moves the photo, so its lines can’t be placed. Hide the wide angle correction, trim or frame first.',
  ),
  straight: msg('The photo is straight already.'),
  uprights: msg('Only its walls were stood up. What lies level is as it was.'),
  part: msg(
    'Its walls are stood up only part of the way: more would cut too much away, or the sliders end.',
  ),
};

/** What a person is told of a photo asked to straighten itself, to be translated; null when it was closed. */
export function straightWords(
  said: LinesProblem | StandSaid,
  by: LensBy,
): string | null {
  if (said === 'gone') return null;
  if (by === 'level' && said === 'none') {
    return msg(
      'No clear horizon was found, so the photo is as it was. Draw a line along something level instead.',
    );
  }
  if (by === 'level' && said === 'straight') {
    return msg('The photo is level already.');
  }
  return WORDS[said];
}

const EDGES = {
  none: msg(
    'No face was found, so the photo is as it was. Drag Edge stretch until what is near the edges looks right.',
  ),
  fine: msg('No face is stretched, so the photo is as it was.'),
  corners: msg(
    'A face in a corner stays a little stretched, as the lines are kept straight. Set Keeps to Round faces for it.',
  ),
  failed: msg('Faces couldn’t be looked for. Drag Edge stretch by hand.'),
  guessed: msg(
    'The file doesn’t say how wide its lens is, so it was taken for 24 mm. Drag Edge stretch if faces look too thin or too wide.',
  ),
};

/** What a person is told of a photo whose edges were fitted to its faces, to be translated; null when there is no more than what is seen. */
export const edgesWords = ({
  projection,
  said,
  guessed,
}: Omit<EdgesFound, 'said'> & {
  said: EdgesFound['said'] | 'failed';
}): string | null => {
  if (projection !== null && guessed) return EDGES.guessed;
  return said && EDGES[said];
};
