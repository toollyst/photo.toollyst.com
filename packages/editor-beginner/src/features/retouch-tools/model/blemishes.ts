import {
  BLEMISH_SENSITIVITY,
  blemishStep,
  blemishStroke,
  findBlemishesFlow,
  healBlemishes,
} from '@photo/doc';
import { msg, photoPorts } from '@photo/editor';
import { type FaceBlemish, facesBlemishesAt } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import type { MarksKind } from './found-marks';
import { BLEMISHES } from './settings';

/** The marks on the skin of the photo's faces: pimples and sores, and moles and freckles, which are the person's own. */
export const blemishes = {
  tool: BLEMISHES,
  thing: 'blemishes',
  sensitivity: BLEMISH_SENSITIVITY,
  step: blemishStep,
  async find(photo) {
    const found = await findBlemishesFlow(photo, photoPorts(photo.id));
    if ('marks' in found) return found;
    say(msg('No face was found'), msg('Heal other skin with Heal.'));
    return null;
  },
  seen: facesBlemishesAt,
  isOwn: ({ kind }) => kind === 'mole',
  stroke: blemishStroke,
  heal: healBlemishes,
  pressed: 0.008,
  none: () =>
    say(
      msg('No blemish stands out'),
      msg('Raise the sensitivity for fainter ones, or press one.'),
    ),
} satisfies MarksKind<FaceBlemish> as unknown as MarksKind;
