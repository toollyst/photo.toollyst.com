import { type HeldTool, msg } from '@photo/editor';
import { MoveHorizontalIcon } from 'lucide-react';

import { WIDTH_TOOL } from '../../../shared/ui/outline-part';
import { OptionsTile } from '../../../shared/ui/ways';
import { WidthButtons, WidthOptions } from '../ui/options';
import { WidthStage } from '../ui/width-stage';

/** How wide a line is, changed on the line itself. */
export const lineWidthTool: HeldTool = {
  id: WIDTH_TOOL,
  name: msg('Line width'),
  icon: MoveHorizontalIcon,
  keys: ['shift+t'],
  kind: 'held',
  group: 'draw',
  on: 'selected',
  Options: WidthOptions,
  Row: ({ photoId }) => <WidthButtons photoId={photoId} phone />,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <WidthStage photoId={photoId} />,
};
