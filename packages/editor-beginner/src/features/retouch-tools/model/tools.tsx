import { type HeldTool, msg } from '@photo/editor';
import {
  BandageIcon,
  CircleDotDashedIcon,
  EraserIcon,
  LassoSelectIcon,
  PointerIcon,
  ScanEyeIcon,
  SmileIcon,
  StampIcon,
  SunMoonIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';

import { BlemishOptions, BlemishRow } from '../ui/blemish-options';
import { DustOptions, DustRow } from '../ui/dust-options';
import { EraseOptions, EraseRow } from '../ui/erase-options';
import { EraseStage } from '../ui/erase-stage';
import { MarksMore } from '../ui/marks-parts';
import { BlemishStage, DustStage } from '../ui/marks-stage';
import { PaintOptions, PaintRow, RetouchMore } from '../ui/options';
import { CloneStage, DodgeStage, HealStage, RubStage } from '../ui/paint-stage';
import { PatchOptions, PatchRow } from '../ui/patch-options';
import { PatchStage } from '../ui/patch-stage';
import { RedEyeMore, RedEyeOptions, RedEyeRow } from '../ui/red-eye-options';
import { RedEyeStage } from '../ui/red-eye-stage';
import { blemishes } from './blemishes';
import { dust } from './dust';
import { finishErasing } from './erase';
import { takeMarks } from './found-marks';
import { finishStrokes } from './paint';
import { takePatch } from './patch';
import { takeRedEye } from './red-eye';
import {
  BLEMISHES,
  type BrushTool,
  CLONE,
  DODGE,
  DUST,
  ERASE,
  HEAL,
  PATCH,
  type PaintTool,
  RED_EYE,
  RUB,
  startPainting,
} from './settings';

type Part = ComponentType<{ photoId: string }>;

/** A tool whose strokes paint the picture. */
const painting = (
  tool: PaintTool,
  more: Pick<HeldTool, 'name' | 'icon' | 'keys' | 'Stage'>,
): HeldTool => ({
  kind: 'held',
  id: tool,
  group: 'retouch',
  on: 'photo',
  Options: function RetouchOptions({ photoId }) {
    return <PaintOptions photoId={photoId} tool={tool} />;
  },
  Row: function RetouchRow({ photoId }) {
    return <PaintRow photoId={photoId} tool={tool} />;
  },
  RowEnd: moreOf(tool),
  onTake: startPainting,
  finish: finishStrokes,
  ...more,
});

const moreOf = (tool: BrushTool): Part =>
  function RetouchEnd({ photoId }) {
    return <RetouchMore photoId={photoId} tool={tool} />;
  };

/** The tools that mend the photo by hand, in the order they stand. */
export const RETOUCH_TOOLS: readonly HeldTool[] = [
  {
    kind: 'held',
    id: ERASE,
    name: msg('Erase'),
    group: 'retouch',
    icon: EraserIcon,
    keys: ['j'],
    on: 'photo',
    Options: EraseOptions,
    Row: EraseRow,
    RowEnd: moreOf(ERASE),
    Stage: EraseStage,
    onTake: startPainting,
    finish: finishErasing,
  },
  painting(HEAL, {
    name: msg('Heal'),
    icon: BandageIcon,
    keys: ['shift+j'],
    Stage: HealStage,
  }),
  {
    kind: 'held',
    id: BLEMISHES,
    name: msg('Blemishes'),
    group: 'retouch',
    icon: SmileIcon,
    keys: [],
    on: 'photo',
    Options: BlemishOptions,
    Row: BlemishRow,
    RowEnd: MarksMore,
    Stage: BlemishStage,
    onTake: (photoId) => takeMarks(blemishes, photoId),
  },
  {
    kind: 'held',
    id: DUST,
    name: msg('Dust'),
    group: 'retouch',
    icon: CircleDotDashedIcon,
    keys: [],
    on: 'photo',
    Options: DustOptions,
    Row: DustRow,
    RowEnd: MarksMore,
    Stage: DustStage,
    onTake: (photoId) => takeMarks(dust, photoId),
  },
  painting(CLONE, {
    name: msg('Clone stamp'),
    icon: StampIcon,
    keys: ['s'],
    Stage: CloneStage,
  }),
  {
    kind: 'held',
    id: PATCH,
    name: msg('Patch'),
    group: 'retouch',
    icon: LassoSelectIcon,
    keys: [],
    on: 'photo',
    Options: PatchOptions,
    Row: PatchRow,
    RowEnd: moreOf(PATCH),
    Stage: PatchStage,
    onTake: (photoId) => {
      startPainting();
      takePatch(photoId);
    },
    // Gone round and taken nowhere, there is nothing to lay.
    drops: true,
  },
  painting(RUB, {
    name: msg('Rubbing'),
    icon: PointerIcon,
    keys: [],
    Stage: RubStage,
  }),
  painting(DODGE, {
    name: msg('Dodge and burn'),
    icon: SunMoonIcon,
    keys: ['d'],
    Stage: DodgeStage,
  }),
  {
    kind: 'held',
    id: RED_EYE,
    name: msg('Red eye'),
    group: 'retouch',
    icon: ScanEyeIcon,
    keys: [],
    on: 'photo',
    Options: RedEyeOptions,
    Row: RedEyeRow,
    RowEnd: RedEyeMore,
    Stage: RedEyeStage,
    onTake: takeRedEye,
  },
];
