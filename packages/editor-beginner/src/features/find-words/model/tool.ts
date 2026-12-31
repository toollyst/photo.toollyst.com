import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { TextSearchIcon } from 'lucide-react';

import { TEXT_TOOL } from '../../../shared/model/tools/typing';
import { beginWords, FIND_WORDS } from '../../../shared/model/words';
import { WordsOptions } from '../ui/words-options';
import { WordsStage } from '../ui/words-stage';

/** Looks through the words of all the photo's texts: finds and replaces, checks the spelling, changes a font. */
export const findWordsTool: HeldTool = {
  kind: 'held',
  id: FIND_WORDS,
  name: msg('Find and check words'),
  // Its button is with the text's values.
  group: 'color',
  icon: TextSearchIcon,
  keys: ['mod+f'],
  on: 'photo',
  Options: WordsOptions,
  Stage: WordsStage,
  onTake: beginWords,
  fits: (photoId) =>
    !!usePhotoStore
      .getState()
      .photos[photoId]?.steps.some(({ toolId }) => toolId === TEXT_TOOL),
};
