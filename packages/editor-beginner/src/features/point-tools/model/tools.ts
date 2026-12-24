import { type HeldTool, msg, SELECT } from '@photo/editor';
import { HandIcon, MousePointer2Icon } from 'lucide-react';

/** Picks things on the photo and moves them: what is in hand when nothing else is. */
export const selectTool: HeldTool = {
  kind: 'held',
  id: SELECT,
  name: msg('Select'),
  group: 'select',
  icon: MousePointer2Icon,
  keys: ['v'],
  on: 'selected',
};

/** Moves the view: a press on the stage reaches nothing else. */
export const handTool: HeldTool = {
  kind: 'held',
  id: 'hand',
  name: msg('Hand tool'),
  group: 'select',
  icon: HandIcon,
  keys: ['h'],
  on: 'selected',
  mouseOnly: true,
};
