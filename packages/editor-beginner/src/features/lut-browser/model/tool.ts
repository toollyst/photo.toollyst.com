import { type HeldTool, LUT_BROWSER, msg } from '@photo/editor';
import { SwatchBookIcon } from 'lucide-react';

import { begin, end, isStill } from '../../../shared/model/lut-pick';
import { leaveGrid } from '../../../shared/model/tools/pick-grid';
import { LutOptions } from '../ui/lut-options';

/**
 * The LUTs the person keeps, each on this photo, in place of the values:
 * the mouse or the keys on one show it on the photo itself, a press puts it
 * on. It is for the place it was opened for alone (`shared/model/lut-pick`).
 */
export const lutBrowser: HeldTool = {
  kind: 'held',
  id: LUT_BROWSER,
  name: msg('LUT'),
  group: 'color',
  icon: SwatchBookIcon,
  keys: [],
  on: 'photo',
  inValues: true,
  Options: LutOptions,
  // Nothing on the photo is taken: what is looked at is seen there.
  Stage: () => null,
  onTake: begin,
  onPutDown(photoId) {
    end(photoId);
    leaveGrid(photoId, LUT_BROWSER);
  },
  stays: isStill,
};
