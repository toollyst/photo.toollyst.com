import {
  artboardsOf,
  type GroupTransform,
  inGroup,
  MATCH_TOOL,
  type PhotoDocument,
  placedBox,
  replayChange,
  showsThrough,
  transformSteps,
  zoneSpans,
} from '@photo/doc';
import {
  boxToImage,
  fitAspect,
  getLayerSpec,
  layerKindOf,
  openEnds,
  type PathData,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type Placement,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useRef, useState } from 'react';

import {
  BOARD_TOOL,
  inputAt,
  isStepLocked,
  isStepOn,
  nodeOf,
  outputOf,
  type Photo,
  pictureAspect,
  type StepPlace,
  stepHandles,
  stepPlaces,
  stepZone,
  usePhotoStore,
} from '../../../entities/photo';
import {
  boundsOf,
  drawnPlacement,
  lastInFrame,
  maskHandles,
  maskOverlayShown,
  placedItems,
  useMaskOverlay,
} from '../../../features/canvas-handles';
import { type StageImage, stageOf } from '../../../features/compare-view';
import { usePicked } from '../../../features/edit-steps';

/** An open end of the selected path, where the pen carries it on. */
type PenEnd = {
  subpath: number;
  end: PathEnd;
  point: PathPoint;
  /** The other end of that part, where finishing closes it. */
  other: PathXY | null;
};

export type StageEditOptions = {
  /** Lab mode: every layer's handles, raw. */
  lab: boolean;
  /** The picture is being compared with what comes before it. */
  comparing?: boolean;
  /** The handles are put away to see the result alone. */
  preview?: boolean;
  /** The move tool is on, so several picked move as one. */
  moving?: boolean;
  /**
   * Always the whole picture, whatever is selected, from the worker's
   * latest frame. Left out, a tool shows its own result and the output
   * shows its saved file.
   */
  whole?: boolean;
  /** Whose masks are dragged and painted as their layer is selected: all, or only those that say what the layer works on (`maskIsInput`), the others having a tool of their own. */
  masks?: 'all' | 'input';
};

/** Which handles of the selected step are dragged: its box, mask or points. */
type Target = {
  stepId: string | null;
  kind: string | null;
  mask: boolean;
  points: boolean;
};

/**
 * Layers looked at finished while their frame is dragged: what it only
 * measures (what should be gray, the part whose colors are matched), and
 * what is blurred or made of cells inside it or outside.
 */
const SEEN_FINISHED: ReadonlySet<string> = new Set([
  'layer:balance',
  MATCH_TOOL,
  'layer:blur',
  'layer:pixelate',
  'layer:red-eye',
]);
/** Whether a layer's mask says something else than where it shows, and no tool of its own changes it: the edge a color is taken from. */
const maskIsInput = (toolId: string) => {
  const spec = getLayerSpec(layerKindOf(toolId) ?? '');
  return !!spec?.maskIsInput && !spec.retouch;
};
const NO_IDS: string[] = [];
const NO_PLACES: StepPlace[] = [];

/**
 * What the photo's stage shows and lets you drag, for the selection: the
 * picture (its input under a frame, the whole picture under a layer added
 * by hand), the items that can be picked by clicking, the selected step's
 * box, frame, mask or path points, and several picked moving as one. The
 * Beginner editor's stage draws from it.
 */
export function useStageEdit(
  photo: Photo,
  {
    lab,
    comparing = false,
    preview = false,
    moving = true,
    whole = false,
    masks = 'all',
  }: StageEditOptions,
) {
  const results = usePhotoStore((s) => s.results[photo.id]);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NO_IDS));
  const node = nodeOf(photo, results);
  const tool = node.kind === 'step' ? getTool(node.step.toolId) : undefined;

  // A locked one keeps its place: no handles, no nudging, no picking. One
  // on a smart object has its box in that layer's own canvas, not where it
  // shows: no handles there either.
  const live =
    node.kind === 'step' &&
    isStepOn(photo, node.step) &&
    !isStepLocked(photo, node.step) &&
    !showsThrough(photo, node.step);
  const handles =
    live && node.kind === 'step'
      ? stepHandles(node.step, lab, node.frame)
      : null;
  // Places it holds (a light, a sharp zone, a path), beside its mask's
  // handles; not while several picked move as one.
  const places =
    live && !preview && picked.length < 2 && node.kind === 'step'
      ? stepPlaces(node.step)
      : NO_PLACES;
  // A layer's mask is shaped on the canvas too: its frame or gradient points.
  const mask =
    live &&
    node.kind === 'step' &&
    (masks === 'all' || maskIsInput(node.step.toolId))
      ? maskHandles(node.step, node.frame)
      : null;
  const stepId = node.kind === 'step' ? node.step.id : null;
  const [target, setTarget] = useState<Target>({
    stepId,
    kind: mask?.kind ?? null,
    mask: false,
    points: false,
  });
  if (target.stepId !== stepId || target.kind !== (mask?.kind ?? null)) {
    // A mask just chosen for this step is what you want to shape next.
    setTarget({
      stepId,
      kind: mask?.kind ?? null,
      mask: target.stepId === stepId && !!mask,
      points: false,
    });
  }
  // With both a box and a mask, the mask just chosen is what you drag.
  const maskMode = !!mask && (!handles || target.mask);
  const editing = (!!handles || !!mask) && !preview;
  const editingBox = !!handles && !preview && !maskMode;
  const editingMask = !!mask && !preview && maskMode;
  // A path's points, edited in place of its box when asked.
  const pathOf =
    node.kind === 'step' &&
    node.step.toolId === 'layer:path' &&
    handles?.type === 'transform' &&
    tool
      ? {
          path: valuesOf(tool, node.step).path as PathData,
          prop: handles.path.replace(/placement$/, 'path'),
        }
      : null;
  const editingPoints = editingBox && !!pathOf && target.points;
  // The selected path's open ends, in 0–1 units of the picture: the pen
  // started on one carries the path on, the other end closes it.
  const penEnds: PenEnd[] =
    pathOf && handles?.type === 'transform' && node.kind === 'step'
      ? openEnds(pathOf.path).map(({ subpath, end, point }) => {
          const placement = handles.value as Placement;
          const toImage = (p: PathXY) => boxToImage(p, placement, node.frame);
          const points = pathOf.path[subpath].points;
          // Facing out: the start's handles swap, as if it were an end.
          const out = end === 'end' ? point.out : point.in;
          const into = end === 'end' ? point.in : point.out;
          const other = end === 'end' ? points[0] : points[points.length - 1];
          return {
            subpath,
            end,
            point: {
              ...toImage(point),
              ...(into ? { in: toImage(into) } : {}),
              ...(out ? { out: toImage(out) } : {}),
            },
            other: points.length > 1 ? toImage(other) : null,
          };
        })
      : [];
  const overlayChoice = useMaskOverlay((s) => s.shown);
  const tinted = !!mask && maskOverlayShown(overlayChoice, mask.kind);
  // Width / height of the picture an overlay's box follows, e.g. a logo.
  const shapeAspect = usePhotoStore((s) => {
    const id = handles?.shapeOf;
    const other = id ? s.photos[id] : undefined;
    if (!id || !other) return 0;
    const size = outputOf(other, s.results[id]);
    return size.height ? size.width / size.height : 0;
  });
  // A frame (crop, blur area) is drawn over the step's input; an overlay's
  // box sits over the result, so you see it as you move it, and so does the
  // frame of what is looked at finished.
  const framed = editingBox && handles?.type === 'rect';
  const overInput =
    framed && node.kind === 'step' && !SEEN_FINISHED.has(node.step.toolId);
  // A layer added by hand is edited over the whole picture, as in an image
  // editor: the layers above it stay in view. A tool shows its own result,
  // unless the whole picture is always shown.
  const composite =
    node.kind === 'step' &&
    !comparing &&
    !overInput &&
    (whole || (!!layerKindOf(node.step.toolId) && isStepOn(photo, node.step)));
  // A canvas step with nothing to drag on the stage (Center subject, a
  // size) is seen finished too, with the canvas steps and layers after it.
  const finished =
    composite &&
    whole &&
    stepZone(node.step) === 'canvas' &&
    !stepHandles(node.step, lab, node.frame);
  // The frame shown, when it is a step's result: texts, images and shapes in
  // it can be picked by clicking them.
  const shownIndex =
    node.kind === 'step' && !finished
      ? composite
        ? lastInFrame(photo, node.index)
        : node.index
      : node.kind === 'group' && !whole
        ? node.end
        : node.kind === 'output' || whole
          ? photo.steps.length - 1
          : -1;
  const shownFrame = inputAt(photo, results, shownIndex + 1);
  // Until its first calculation is done, a photo with a picture of how it
  // ended up (a Recent work) shows that, not each step as it comes.
  const firstLook =
    photo.steps.length && results?.output === undefined
      ? photo.firstLook
      : undefined;
  // Files cut in a grid (a split); an artboard's file is named.
  const tiles = results?.tiles ?? [];
  const split = tiles.length > 0 && tiles[0].name === undefined;
  // The design's pages, over any picture of the finished canvas: after its
  // canvas steps, and not while a frame is dragged over a step's input.
  const artboards =
    !overInput && shownIndex >= zoneSpans(photo).canvas[1] - 1
      ? (artboardsOf(photo)?.boards ?? [])
      : [];
  const pickable =
    !firstLook &&
    !overInput &&
    !editingMask &&
    !comparing &&
    !split &&
    shownIndex >= 0
      ? placedItems(photo, shownIndex, shownFrame, pictureAspect).filter(
          (item) =>
            !isStepLocked(
              photo,
              photo.steps.find((step) => step.id === item.stepId),
            ),
        )
      : [];
  // Several picked (⇧-click, a box dragged), or a layer selected: their
  // boxes move, scale and turn as one, in one box.
  const named =
    picked.length > 1
      ? picked
      : node.kind === 'step' &&
          node.step.toolId === BOARD_TOOL &&
          node.step.groupId
        ? [node.step.groupId]
        : node.kind === 'group' && node.group.board
          ? [node.group.id]
          : [];
  const togetherItems =
    named.length && moving
      ? pickable.filter((item) => {
          const step = photo.steps.find((each) => each.id === item.stepId);
          return (
            !item.through &&
            !!step &&
            !!placedBox(step) &&
            named.some((id) => {
              // A layer's own step stands for the layer.
              const board = photo.steps.find(
                (each) => each.id === id && each.toolId === BOARD_TOOL,
              )?.groupId;
              const groupId = board ?? (photo.groups[id] ? id : undefined);
              // What is on it, and on the layers in it.
              return groupId ? inGroup(photo, step, groupId) : id === step.id;
            })
          );
        })
      : [];
  const group =
    togetherItems.length > 1 || (named.length === 1 && togetherItems.length)
      ? { ids: togetherItems.map((item) => item.stepId), items: togetherItems }
      : null;
  // What a drag measures from: the photo as it was when the drag began, and
  // what the drag has made of it so far.
  const dragStart = useRef<{
    start: PhotoDocument;
    so: Pick<PhotoDocument, 'steps' | 'groups'>;
  } | null>(null);
  const moveTogether = (how: GroupTransform, first: boolean) => {
    if (!group) return;
    usePhotoStore.getState().edit(photo.id, (now) => {
      if (first || !dragStart.current) {
        const { steps, groups, selection } = now;
        const start = { steps, groups, selection };
        dragStart.current = { start, so: start };
      }
      const { start, so } = dragStart.current;
      const made = transformSteps(start, group.ids, {
        ...how,
        size: shownFrame,
      });
      const next = {
        steps: made?.steps ?? start.steps,
        groups: made?.groups ?? start.groups,
      };
      dragStart.current = { start, so: next };
      // Onto the photo as it is now: an agent may have changed it meanwhile.
      const without = replayChange(so, start, now);
      return {
        label: made?.label ?? 'Move items',
        selection: now.selection,
        live: true,
        result: undefined,
        ...replayChange(start, next, without),
      };
    });
  };
  /** A new drag of the group's box starts from the photo as it is then. */
  const startTogether = () => {
    dragStart.current = null;
  };

  // A layer added by hand gets an image editor's rulers, marking its box.
  const drawn =
    node.kind === 'step' && handles?.type === 'transform'
      ? drawnPlacement(node.step, node.frame, pictureAspect)
      : null;
  /** The selected box on the rulers (0–1 units of the picture), if any. */
  const highlight =
    node.kind !== 'step'
      ? null
      : editingMask && (mask.kind === 'rect' || mask.kind === 'ellipse')
        ? mask.value
        : editingMask && mask.kind === 'leaning'
          ? boundsOf(mask.value, node.frame)
          : drawn
            ? boundsOf(drawn, node.frame)
            : framed && node.input
              ? fitAspect(handles.rect, handles.aspect, node.input)
              : null;

  // The output is its saved file, unless the whole picture is always shown
  // from the worker (it follows every drag, without waiting for encoding).
  const image: StageImage = firstLook
    ? { width: firstLook.width, height: firstLook.height, url: firstLook.url }
    : node.kind === 'output'
      ? whole
        ? stageOf(photo.id, shownFrame)
        : {
            width: node.asset.width,
            height: node.asset.height,
            url: node.asset.url,
            thumbUrl: node.asset.thumbUrl,
          }
      : stageOf(
          photo.id,
          overInput && node.input
            ? node.input
            : composite || whole
              ? shownFrame
              : node.frame,
        );

  return {
    results,
    node,
    tool,
    picked,
    handles,
    places,
    mask,
    target,
    setTarget,
    maskMode,
    editing,
    editingBox,
    editingMask,
    pathOf,
    editingPoints,
    penEnds,
    tinted,
    shapeAspect,
    overInput,
    composite,
    shownIndex,
    shownFrame,
    /** Showing the first look: the frame's size isn't known yet. */
    firstLooking: !!firstLook,
    pickable,
    /** The design's pages to frame over the picture, in its pixels. */
    artboards,
    group,
    moveTogether,
    startTogether,
    highlight,
    image,
  };
}

export type StageEdit = ReturnType<typeof useStageEdit>;
