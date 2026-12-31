import { type HeldTool, msg } from '@photo/editor';
import { PipetteIcon } from 'lucide-react';

import { DROPPER } from '../../../shared/model/tools/dropper';
import { DropperStage } from '../ui/dropper-stage';

/**
 * A press on what should be gray makes it gray: the photo's temperature and
 * tint, one undo, and the dropper goes back. What is selected stays so, and
 * the column shows the photo's values meanwhile.
 */
export const whiteBalanceTool: HeldTool = {
  kind: 'held',
  id: DROPPER,
  name: msg('White balance dropper'),
  group: 'color',
  icon: PipetteIcon,
  keys: ['w'],
  on: 'photo',
  Stage: DropperStage,
};
