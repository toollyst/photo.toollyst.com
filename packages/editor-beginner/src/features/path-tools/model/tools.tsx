import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { PenToolIcon, SplineIcon, VectorSquareIcon } from 'lucide-react';
import { lineOfPhoto } from '../../../shared/model/tools/photo-line';
import type { Way } from '../lib/drawn';
import {
  PenOptions,
  PenRow,
  PenRowEnd,
  PointsOptions,
  PointsRow,
  PointsRowEnd,
} from '../ui/options';
import { PenStage } from '../ui/pen-stage';
import { PointsStage } from '../ui/points-stage';
import { CURVATURE, canFinish, finishLine, PEN, POINTS } from './draw';
import { pickAllPoints } from './points';

/** One a line is drawn with, point by point, which waits until it is ended. */
const drawing = (
  way: Way,
  tool: Pick<HeldTool, 'id' | 'name' | 'icon' | 'keys'>,
): HeldTool => ({
  ...tool,
  kind: 'held',
  group: 'draw',
  on: 'photo',
  Options: ({ photoId }) => (
    <PenOptions photoId={photoId} handles={way === 'pen'} />
  ),
  Row: ({ photoId }) => <PenRow photoId={photoId} handles={way === 'pen'} />,
  RowEnd: PenRowEnd,
  Stage: ({ photoId }) => <PenStage photoId={photoId} way={way} />,
  keeps: true,
  ready: canFinish,
  finish: finishLine(way),
});

const hasPoints = (photoId: string) =>
  !!lineOfPhoto(usePhotoStore.getState().photos[photoId]);

/** The tools that draw paths by hand and edit their points. */
export const PATH_TOOLS: readonly HeldTool[] = [
  drawing('pen', {
    id: PEN,
    name: msg('Pen'),
    icon: PenToolIcon,
    keys: ['p'],
  }),
  drawing('curvature', {
    id: CURVATURE,
    name: msg('Curvature'),
    icon: SplineIcon,
    keys: ['shift+p'],
  }),
  {
    id: POINTS,
    name: msg('Edit points'),
    icon: VectorSquareIcon,
    keys: ['a'],
    kind: 'held',
    group: 'draw',
    on: 'selected',
    Options: PointsOptions,
    Row: PointsRow,
    RowEnd: PointsRowEnd,
    Stage: PointsStage,
    fits: hasPoints,
    stays: hasPoints,
    selectAll: pickAllPoints,
  },
];
