import { selectedThing } from '@photo/doc';
import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { SplineIcon, SquarePlusIcon } from 'lucide-react';

import { NEXT_BOX, TEXT_ONTO } from '../../../shared/model/tools/text-room';
import { TEXT_TOOL } from '../../../shared/model/tools/typing';
import { NextBoxOptions, NextBoxStage } from '../ui/next-box';
import { OntoOptions, OntoStage } from '../ui/onto';

const onText = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!photo && selectedThing(photo)?.toolId === TEXT_TOOL;
};

/** Puts the text selected on the line, or in the shape, that is pressed. */
export const ontoTool: HeldTool = {
  kind: 'held',
  id: TEXT_ONTO,
  name: msg('Text on a line or in a shape'),
  // Its buttons are with the text's values.
  group: 'color',
  icon: SplineIcon,
  keys: [],
  on: 'selected',
  Options: OntoOptions,
  Stage: OntoStage,
  fits: onText,
  stays: onText,
};

/** Draws one more box the text selected runs on into. */
export const nextBoxTool: HeldTool = {
  kind: 'held',
  id: NEXT_BOX,
  name: msg('Next text box'),
  group: 'color',
  icon: SquarePlusIcon,
  keys: [],
  on: 'selected',
  Options: NextBoxOptions,
  Stage: NextBoxStage,
  fits: onText,
  stays: onText,
};
