import {
  DUST_SENSITIVITY,
  dustStep,
  dustStroke,
  findDustFlow,
  healDust,
} from '@photo/doc';
import { msg, photoPorts } from '@photo/editor';
import { type DustSpeck, dustAt } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import type { MarksKind } from './found-marks';
import { DUST } from './settings';

/** The dust that lay on the sensor, where the photo is even enough to show it. */
export const dust = {
  tool: DUST,
  thing: 'dust',
  sensitivity: DUST_SENSITIVITY,
  step: dustStep,
  find: (photo) => findDustFlow(photo, photoPorts(photo.id)),
  seen: dustAt,
  stroke: dustStroke,
  heal: healDust,
  pressed: 0.01,
  none: () =>
    say(
      msg('No dust stands out'),
      msg('Raise the sensitivity for fainter specks, or press one.'),
    ),
} satisfies MarksKind<DustSpeck> as unknown as MarksKind;
