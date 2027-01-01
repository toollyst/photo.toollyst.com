import { type HeldTool, msg } from '@photo/editor';
import { RotateCwSquareIcon } from 'lucide-react';

/** Turns the view round its middle, as paper is turned to draw on: the photo stays as it is. */
export const turnTool: HeldTool = {
  kind: 'held',
  id: 'turn-view',
  name: msg('Turn the view'),
  group: 'view',
  icon: RotateCwSquareIcon,
  keys: ['shift+h'],
  on: 'selected',
  mouseOnly: true,
};
