import { type HeldTool, msg } from '@photo/editor';
import { PencilIcon, ScissorsLineDashedIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { HandStage } from '../ui/hand-stage';
import {
  EraserOptions,
  EraserRow,
  PencilOptions,
  PencilRow,
} from '../ui/options';
import { PATH_ERASER, PENCIL } from './ways';

/** The tools that draw paths as a hand goes, and mend them as it rubs. */
export const HAND_PATH_TOOLS: readonly HeldTool[] = [
  {
    id: PENCIL,
    name: msg('Pencil'),
    icon: PencilIcon,
    keys: ['n'],
    kind: 'held',
    group: 'draw',
    on: 'photo',
    Options: PencilOptions,
    Row: PencilRow,
    RowEnd: OptionsTile,
    Stage: ({ photoId }) => <HandStage photoId={photoId} tool={PENCIL} />,
  },
  {
    id: PATH_ERASER,
    name: msg('Path eraser'),
    icon: ScissorsLineDashedIcon,
    keys: ['shift+e'],
    kind: 'held',
    group: 'draw',
    on: 'selected',
    Options: EraserOptions,
    Row: EraserRow,
    RowEnd: OptionsTile,
    Stage: ({ photoId }) => <HandStage photoId={photoId} tool={PATH_ERASER} />,
  },
];
