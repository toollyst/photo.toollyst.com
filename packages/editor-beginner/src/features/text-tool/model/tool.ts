import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { TypeIcon } from 'lucide-react';

import {
  TYPE,
  typingNow,
  typingOver,
} from '../../../shared/model/tools/typing';
import { TextStage } from '../ui/text-stage';
import { typeInMiddle } from './start';

const byFinger = () => window.matchMedia('(pointer: coarse)').matches;

/** Types on the photo: in a text there is, or in a new one where it is pressed. */
export const textTool: HeldTool = {
  kind: 'held',
  id: TYPE,
  name: msg('Text'),
  group: 'type',
  icon: TypeIcon,
  keys: ['t'],
  // What it types in is what is selected: its values are beside the photo.
  on: 'selected',
  Stage: TextStage,
  // A finger types at once: one press puts a text in the middle.
  onTake: (photoId) => {
    if (!typingNow() && byFinger()) typeInMiddle(photoId);
  },
  onPutDown: typingOver,
  stays: (photoId) => {
    const typing = typingNow();
    if (typing?.photoId !== photoId) return true;
    const selection = usePhotoStore.getState().photos[photoId]?.selection;
    return selection?.kind === 'step' && selection.stepId === typing.stepId;
  },
};
