import { type HeldTool, msg } from '@photo/editor';
import { SwatchBookIcon } from 'lucide-react';

import {
  leaveGrid,
  PROFILE_BROWSER,
} from '../../../shared/model/tools/pick-grid';
import { ProfileOptions } from '../ui/profile-options';
import { beginPicking, endPicking } from './profiles';

/** The photo's profiles, each on this photo, picked as a LUT is: over them on the stage, pressed on the photo. */
export const profileBrowser: HeldTool = {
  kind: 'held',
  id: PROFILE_BROWSER,
  name: msg('Profile'),
  group: 'color',
  icon: SwatchBookIcon,
  keys: [],
  on: 'photo',
  inValues: true,
  Options: ProfileOptions,
  // Nothing on the photo is taken: what is looked at is seen there.
  Stage: () => null,
  onTake: beginPicking,
  onPutDown(photoId) {
    endPicking(photoId);
    leaveGrid(photoId, PROFILE_BROWSER);
  },
};
