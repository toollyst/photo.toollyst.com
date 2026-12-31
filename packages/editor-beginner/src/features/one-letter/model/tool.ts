import { selectedThing } from '@photo/doc';
import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { LetterTextIcon } from 'lucide-react';

import {
  ONE_LETTER,
  useOneLetter,
} from '../../../shared/model/tools/one-letter';
import { canType } from '../../../shared/model/tools/typing';
import { LetterOptions } from '../ui/letter-options';
import { LetterStage } from '../ui/letter-stage';

/** The text selected, where its letters can be taken one by one. */
const fits = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo && selectedThing(photo);
  return !!photo && !!step && canType(photo, step);
};

/** Moves, turns and scales a text's letters one by one; the text stays text. */
export const oneLetterTool: HeldTool = {
  kind: 'held',
  id: ONE_LETTER,
  name: msg('Letters one by one'),
  // Its button is with the text's values.
  group: 'color',
  icon: LetterTextIcon,
  keys: [],
  on: 'selected',
  Options: LetterOptions,
  Stage: LetterStage,
  fits,
  stays: fits,
  onPutDown: () => useOneLetter.setState({ letter: null }),
};
