import { type HeldTool, msg } from '@photo/editor';
import { BlendIcon } from 'lucide-react';

import { GRADIENT_TOOL } from '../../../shared/ui/fill-part';
import { OptionsTile } from '../../../shared/ui/ways';
import { GradientOptions, GradientRow } from '../ui/options';
import { GradientStage } from '../ui/stage';

/** A gradient dragged on the photo: its line, its points, or a mesh of them. */
export const gradientTool: HeldTool = {
  id: GRADIENT_TOOL,
  name: msg('Gradient on the photo'),
  icon: BlendIcon,
  keys: ['g'],
  kind: 'held',
  group: 'draw',
  on: 'selected',
  Options: GradientOptions,
  Row: GradientRow,
  RowEnd: OptionsTile,
  Stage: GradientStage,
};
