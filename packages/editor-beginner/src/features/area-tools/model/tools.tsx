import { stepZone } from '@photo/doc';
import {
  forgetBoxes,
  type HeldTool,
  MASK_TOOL,
  msg,
  type ReadThing,
  selectOne,
  type ToolStageProps,
  usePhotoStore,
} from '@photo/editor';
import {
  BoxIcon,
  BrushIcon,
  CircleDashedIcon,
  LassoIcon,
  MagnetIcon,
  MountainIcon,
  PaintbrushVerticalIcon,
  PentagonIcon,
  ScalingIcon,
  SquareDashedIcon,
  UsersIcon,
  VenetianMaskIcon,
  WandIcon,
} from 'lucide-react';
import {
  REFINE_TOOL,
  TRANSFORM_TOOL,
} from '../../../shared/model/tools/edge-look';
import {
  AreaOptions,
  AreaRow,
  AreaRowEnd,
  AreaWorksButton,
  FinderOptions,
  type Way,
} from '../ui/area-options';
import { FindStage } from '../ui/find-stage';
import { MaskOptions, MaskPhoneEnd, MaskPhoneRow } from '../ui/mask-options';
import { MaskStage } from '../ui/mask-stage';
import { OutlineStage } from '../ui/outline-stage';
import { RefineOptions, RefineRow, RefineRowEnd } from '../ui/refine-options';
import { RefineStage } from '../ui/refine-stage';
import { ObjectBrushRow, RubOptions, RubRow } from '../ui/rub-options';
import { ObjectBrushStage, RubStage } from '../ui/rub-stage';
import { ShapeStage } from '../ui/shape-stage';
import { TransformOptions, TransformRow } from '../ui/transform-options';
import { TransformStage } from '../ui/transform-stage';
import {
  finishMaskStrokes,
  fitsMask,
  keepsMaskHeld,
  takeMask,
} from './mask-tool';
import { QUICK_TOOL, useObjectDrag } from './rub';
import { canClose, closeOutline } from './select';

/**
 * A step that shapes the canvas (Crop) selected shows its own frame over the
 * photo as it was before it: an area is drawn on the photo as it is.
 */
function showPhoto(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const { selection } = photo ?? {};
  const step =
    selection?.kind === 'step' &&
    photo.steps.find(({ id }) => id === selection.stepId);
  if (step && stepZone(step) === 'canvas') {
    selectOne(photoId, { kind: 'source' });
  }
}

const areaTool = (
  way: Way,
  tool: Pick<HeldTool, 'id' | 'name' | 'icon' | 'keys' | 'Stage'>,
): HeldTool => ({
  ...tool,
  kind: 'held',
  group: 'area',
  on: 'photo',
  Options: ({ photoId }) => <AreaOptions photoId={photoId} way={way} />,
  Row: AreaRow,
  RowEnd: AreaRowEnd,
  onTake: showPhoto,
});

type Finds = { photoId: string; thing: ReadThing };

/** Whether a tool that finds is brushed over what it finds. */
const useBrushes = (thing: ReadThing) =>
  useObjectDrag((s) => s.paints) && thing === 'object';

function Finds({ photoId, thing }: Finds) {
  return useBrushes(thing) ? (
    <ObjectBrushStage photoId={photoId} />
  ) : (
    <FindStage photoId={photoId} thing={thing} />
  );
}

function FindRow({ photoId, thing }: Finds) {
  return useBrushes(thing) ? (
    <ObjectBrushRow photoId={photoId} />
  ) : (
    <AreaRow photoId={photoId} />
  );
}

/** One that finds what is pressed; its id is its feature's. */
const findTool = (
  thing: ReadThing,
  tool: Pick<HeldTool, 'id' | 'name' | 'icon' | 'keys'>,
): HeldTool => ({
  ...tool,
  kind: 'held',
  group: 'area',
  on: 'photo',
  finds: true,
  Options: ({ photoId }) => <FinderOptions photoId={photoId} thing={thing} />,
  Row: ({ photoId }) => <FindRow photoId={photoId} thing={thing} />,
  RowEnd: AreaWorksButton,
  Stage: ({ photoId }) => <Finds photoId={photoId} thing={thing} />,
  onTake: showPhoto,
});

/** One drawn point by point, which waits until it is closed. */
const outlineTool = (
  way: 'lasso' | 'polygon' | 'magnetic',
  tool: Pick<HeldTool, 'id' | 'name' | 'icon' | 'keys'>,
): HeldTool => ({
  ...areaTool(way, {
    ...tool,
    Stage: (props: ToolStageProps) => <OutlineStage {...props} way={way} />,
  }),
  keeps: true,
  ready: canClose,
  finish: closeOutline(tool.id),
});

/** The tools that select a part of the photo by hand, one tile for all: those that draw it, then those that find it. */
export const AREA_TOOLS: readonly HeldTool[] = [
  areaTool('rect', {
    id: 'select-rect',
    name: msg('Rectangle'),
    icon: SquareDashedIcon,
    keys: ['m'],
    Stage: (props) => <ShapeStage {...props} kind="rect" />,
  }),
  areaTool('ellipse', {
    id: 'select-ellipse',
    name: msg('Ellipse'),
    icon: CircleDashedIcon,
    keys: ['shift+m'],
    Stage: (props) => <ShapeStage {...props} kind="ellipse" />,
  }),
  outlineTool('lasso', {
    id: 'select-lasso',
    name: msg('Lasso'),
    icon: LassoIcon,
    keys: ['l'],
  }),
  outlineTool('polygon', {
    id: 'select-polygon',
    name: msg('Polygon'),
    icon: PentagonIcon,
    keys: ['shift+l'],
  }),
  outlineTool('magnetic', {
    id: 'magnetic-lasso',
    name: msg('Magnetic lasso'),
    icon: MagnetIcon,
    keys: [],
  }),
  {
    id: QUICK_TOOL,
    name: msg('Quick selection'),
    icon: PaintbrushVerticalIcon,
    keys: ['k'],
    kind: 'held',
    group: 'area',
    on: 'photo',
    Options: RubOptions,
    Row: RubRow,
    RowEnd: AreaWorksButton,
    Stage: RubStage,
    onTake: showPhoto,
  },
  findTool('people', {
    id: 'select-people',
    name: msg('People'),
    icon: UsersIcon,
    keys: [],
  }),
  findTool('object', {
    id: 'select-object',
    name: msg('Object'),
    icon: BoxIcon,
    keys: ['shift+w'],
  }),
  findTool('color', {
    id: 'select-color',
    name: msg('Color'),
    icon: WandIcon,
    keys: [],
  }),
  findTool('depth', {
    id: 'depth-range',
    name: msg('Depth'),
    icon: MountainIcon,
    keys: [],
  }),
  {
    id: MASK_TOOL,
    name: msg('Mask'),
    icon: VenetianMaskIcon,
    keys: ['q'],
    kind: 'held',
    group: 'area',
    on: 'selected',
    onArea: true,
    Options: MaskOptions,
    Row: MaskPhoneRow,
    RowEnd: MaskPhoneEnd,
    Stage: MaskStage,
    fits: fitsMask,
    stays: keepsMaskHeld,
    onTake: takeMask,
    finish: finishMaskStrokes,
  },
  {
    id: REFINE_TOOL,
    name: msg('Refine selection'),
    icon: BrushIcon,
    keys: [],
    kind: 'held',
    group: 'area',
    on: 'photo',
    onArea: true,
    Options: RefineOptions,
    Row: RefineRow,
    RowEnd: RefineRowEnd,
    Stage: RefineStage,
    onTake: showPhoto,
  },
  {
    id: TRANSFORM_TOOL,
    name: msg('Transform selection'),
    icon: ScalingIcon,
    keys: [],
    kind: 'held',
    group: 'area',
    on: 'photo',
    onArea: true,
    Options: TransformOptions,
    Row: TransformRow,
    Stage: TransformStage,
    onTake: showPhoto,
    onPutDown: forgetBoxes,
  },
];
