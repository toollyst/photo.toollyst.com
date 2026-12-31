import {
  BOARD_TOOL,
  isRetouchStep,
  isStepLocked,
  isThing,
  layerMaskId,
  layerName,
  maskRows,
  maskTarget,
  onlyThingOn,
  type Step,
  takesFringe,
} from '@photo/doc';
import {
  addMaskShape,
  finishMask,
  heldTool,
  holdMask,
  letMaskGo,
  letStartGo,
  MASK_TOOL,
  maskCame,
  maskHeld,
  maskOfLayer,
  type Photo,
  putDown,
  type RowAt,
  removeMaskRow,
  SELECT,
  setMaskHold,
  startOf,
  takeTool,
  toolOf,
  translate,
  useMaskHold,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import { type AreaOp, type AreaShape, stableStringify } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  REFINE_TOOL,
  TRANSFORM_TOOL,
} from '../../../shared/model/tools/edge-look';
import { useValuePress } from '../../../shared/model/value-press';
import { OBJECT_BRUSH, QUICK_TOOL, useObjectDrag } from './rub';

/*
 * The mask tool: the mask of the layer selected, painted on and put together
 * of parts, and nothing else of the photo. The tools that select a part of
 * the photo are its own while it lasts: what they draw or find goes in the
 * mask, and it is back in hand after. It ends with another layer, another
 * photo or a tool of another kind.
 */

type Brush = {
  /** A stroke hides, or shows. */
  hide: boolean;
  /** ⌥ is held: the other way round. */
  turned: boolean;
  /** 0–100. */
  soft: number;
  /** How much of what is there a stroke takes, 1–100. */
  cover: number;
};

export const useMaskBrush = create<Brush>(() => ({
  hide: false,
  turned: false,
  soft: 20,
  cover: 100,
}));

/** Whether a stroke hides, ⌥ held or not. */
export const strokeHides = ({ hide, turned }: Pick<Brush, 'hide' | 'turned'>) =>
  hide !== turned;

type View = {
  /** The cover: by itself where it helps, or as the person switched it. */
  cover: 'auto' | 'on' | 'off';
  /** Something of the mask was done last, not of the layer's values: where it comes by itself, it is there. */
  active: boolean;
  /** The mask alone, in black and white. */
  alone: boolean;
};

export const useMaskView = create<View>(() => ({
  cover: 'auto',
  active: true,
  alone: false,
}));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** The step a mask is of, what it is on its layer. */
const stepOf = (photo: Photo, id: string) => {
  const mask = maskOfLayer(photo, id);
  return photo.steps.find((step) => step.id === (mask?.stepId ?? id));
};

/**
 * Whether what the mask hides is what is to be seen of it, not where it
 * works: of a thing that draws itself, a retouching, a photo cut out.
 */
export function coversHidden(photo: Photo, id: string): boolean {
  const step = stepOf(photo, id) ?? null;
  return (
    !!step &&
    (step.toolId === 'layer:cutout' ||
      isRetouchStep(step) ||
      isThing(photo, step))
  );
}

/** Whether the cover comes by itself: on a correction and a cutout. A thing is painted looking at what comes of it. */
export function coversByItself(photo: Photo, id: string): boolean {
  const step = stepOf(photo, id);
  return !!step && (step.toolId === 'layer:cutout' || !coversHidden(photo, id));
}

/** Whether the color its edge loses is of use on a layer's mask: on what draws itself. */
export function cleansFringe(photo: Photo | undefined, id: string): boolean {
  const step = photo && stepOf(photo, id);
  return !!step && takesFringe(photo, step);
}

/** What is on the layer whose mask is held, whose values are set beside it: the only thing on it, else the layer. */
export function maskedStep(photo: Photo, id: string): Step | null {
  const step = stepOf(photo, id);
  const { groupId } = step ?? {};
  return (
    (step?.toolId === BOARD_TOOL && groupId && onlyThingOn(photo, groupId)) ||
    step ||
    null
  );
}

/** What the layer whose mask is changed is called. */
export function maskedName(photo: Photo, id: string): string {
  const step = stepOf(photo, id);
  return step ? layerName(photo, step) : '';
}

/** Whether a mask starts with hiding: what draws itself is there to be taken away from. */
const hidesFirst = (photo: Photo, id: string) =>
  coversHidden(photo, id) && stepOf(photo, id)?.toolId !== 'layer:cutout';

/** The layer whose mask was held last, by photo: strokes that wait go on it as the tool is put down. */
const lastOf = new Map<string, string>();

/** Whether the layer selected has a mask to change. */
export const fitsMask = (photoId: string): boolean => {
  const photo = photoOf(photoId);
  return !!photo && maskTarget(photo) !== null;
};

/** Takes the mask of the layer selected; back from a tool of its own, it is the one it was. */
export function takeMask(photoId: string) {
  const photo = photoOf(photoId);
  const id = photo && maskTarget(photo);
  if (!photo || !id) {
    toast.add({
      type: 'info',
      title: translate('This has no mask to paint on'),
      description: translate('Select a layer first.'),
    });
    // Once it is in hand: before that there is nothing to put down.
    queueMicrotask(() => putDown(photoId));
    return;
  }
  const known = maskHeld(photoId);
  if (known?.id !== id) {
    holdMask(photoId, id);
    useMaskBrush.setState({ hide: hidesFirst(photo, id) });
    useMaskView.setState({ cover: 'auto', active: true, alone: false });
  } else setMaskHold({ refining: false });
  lastOf.set(photoId, id);
  // What a model's cutout cuts by, for the first stroke not to wait for.
  startOf(photoId, id)?.then(maskCame, () => undefined);
}

/** Whether the same layer is selected, whatever its mask is kept on. */
const isSameSelected = (now: Photo, was: Photo) =>
  stableStringify(now.selection) === stableStringify(was.selection);

/** Whether what is selected is the layer whose mask is held still. */
export function keepsMaskHeld(photoId: string): boolean {
  const photo = photoOf(photoId);
  const hold = maskHeld(photoId);
  return !!photo && !!hold && maskTarget(photo) === hold.id;
}

/** The strokes that wait, as the tool is put down: on the mask all the same. */
export function finishMaskStrokes(photoId: string, pieces: readonly unknown[]) {
  const id = lastOf.get(photoId);
  if (id) finishMask(photoId, id, pieces);
}

function letGo(photoId: string) {
  const id = lastOf.get(photoId);
  lastOf.delete(photoId);
  if (maskHeld(photoId)) letMaskGo();
  if (id) letStartGo(photoId, id);
}

/** Whether a tool is the mask's own while it is held: it selects a part of the photo, or refines the mask's edge. */
function isOwn(id: string): boolean {
  if (id === MASK_TOOL) return true;
  const tool = toolOf(id);
  if (tool?.kind !== 'held' || tool.group !== 'area') return false;
  return id === REFINE_TOOL
    ? !!useMaskHold.getState().now?.refining
    : id !== TRANSFORM_TOOL;
}

/** Whether a tool stays in hand once what it made is in the mask: a brush goes on, stroke by stroke. */
const goesOn = (id: string) =>
  id === MASK_TOOL ||
  id === QUICK_TOOL ||
  (id === OBJECT_BRUSH && useObjectDrag.getState().paints);

/**
 * Goes along with what is in hand on a photo while the editor is open on
 * it: a tool that selects gives the mask tool back once its part is in, or
 * it is put down; another layer selected, or another tool, ends the mask.
 */
export function startMaskSession(photoId: string): () => void {
  const back = () => {
    if (keepsMaskHeld(photoId)) takeTool(photoId, MASK_TOOL);
    else letGo(photoId);
  };
  const stops = [
    useTools.subscribe((state, before) => {
      const tool = state.hands[photoId]?.tool ?? SELECT;
      const was = before.hands[photoId]?.tool ?? SELECT;
      if (tool === was || !maskHeld(photoId)) return;
      if (tool === SELECT) {
        // Taken in place of another, it is there by the time this is over.
        queueMicrotask(() => {
          if (!maskHeld(photoId) || heldTool(photoId) !== SELECT) return;
          if (was === MASK_TOOL) letGo(photoId);
          else back();
        });
      } else if (!isOwn(tool)) letGo(photoId);
    }),
    useMaskHold.subscribe(({ now }, { now: was }) => {
      if (now?.photoId !== photoId) return;
      lastOf.set(photoId, now.id);
      if (was?.photoId === photoId && now.put !== was.put) {
        // Its part is in: the tool that made it is done.
        if (!goesOn(heldTool(photoId))) takeTool(photoId, MASK_TOOL);
        touchMask();
      }
    }),
    usePhotoStore.subscribe((state, before) => {
      const photo = state.photos[photoId];
      const was = before.photos[photoId];
      const hold = maskHeld(photoId);
      if (!hold || photo === was) return;
      const id = photo && maskTarget(photo);
      if (id && id === hold.id) return;
      if (id && was && isSameSelected(photo, was)) {
        // A blur's, on a layer of its own with its first part, or back.
        setMaskHold({ id });
        return;
      }
      const held = heldTool(photoId);
      letGo(photoId);
      if (photo && toolOf(held)?.group === 'area') putDown(photoId);
    }),
  ];
  return () => {
    for (const stop of stops) stop();
    // Another photo is worked on: what waits here goes in, and it is over.
    if (!maskHeld(photoId)) return;
    if (photoOf(photoId)) putDown(photoId);
    letGo(photoId);
  };
}

/** Something was done with the mask: where the cover comes by itself, it is there. */
export const touchMask = () => {
  if (!useMaskView.getState().active) useMaskView.setState({ active: true });
};

// A value of the layer dragged or set: the cover that came by itself goes.
useValuePress.subscribe(({ on }, before) => {
  if (on && !before.on && useMaskHold.getState().now) leaveMaskView();
});
/** A value of the layer is what is worked on now. */
export const leaveMaskView = () => {
  if (useMaskView.getState().active) useMaskView.setState({ active: false });
};

/** The brush in hand: no part is picked, or one painted. */
export const hasBrush = (row: RowAt | null) => !row || row.role === 'brush';

/** Takes the brush to show or to hide: a part picked with handles is let go. */
export function takeBrush(hide: boolean) {
  const { now } = useMaskHold.getState();
  useMaskBrush.setState({ hide });
  if (now && (now.moving || !hasBrush(now.row))) {
    setMaskHold({ row: null, moving: false });
  }
  touchMask();
}

/** Picks a part of the list; pressed again it is let go. */
export function pickRow(photoId: string, row: RowAt | null) {
  const hold = maskHeld(photoId);
  if (!hold) return;
  const same =
    !!row &&
    hold.row?.role === row.role &&
    hold.row.path.join() === row.path.join();
  setMaskHold({ row: same ? null : row });
  touchMask();
}

/** Takes out the part picked (Delete): the layer never goes with it. */
export function deletePicked(photoId: string) {
  const row = maskHeld(photoId)?.row;
  if (row) removeMaskRow(photoId, row);
  touchMask();
}

/** Whether the cover shows, as it is set and by what is done now. */
export function showsCover(
  { cover, active }: Pick<View, 'cover' | 'active'>,
  byItself: boolean,
): boolean {
  return cover === 'on' || (cover === 'auto' && byItself && active);
}

/** Switches the cover: on where it isn't, else off until it is asked for again. */
export function toggleCover(photoId: string) {
  const photo = photoOf(photoId);
  const hold = maskHeld(photoId);
  if (!photo || !hold) return;
  const view = useMaskView.getState();
  const shown = showsCover(view, coversByItself(photo, hold.id));
  useMaskView.setState({ cover: shown ? 'off' : 'on', alone: false });
}

/** Shows the mask alone, or the photo again. */
export const toggleAlone = () =>
  useMaskView.setState(({ alone }) => ({ alone: !alone }));

/** Opens a layer's mask from the layers' list: that layer selected, and the tool in hand. `alone`: in black and white. */
export function openMask(
  photoId: string,
  rowId: string,
  select: () => void,
  alone = false,
) {
  const photo = photoOf(photoId);
  if (!photo || !layerMaskId(photo, rowId)) return;
  const known = maskHeld(photoId);
  select();
  takeTool(photoId, MASK_TOOL);
  if (!maskHeld(photoId)) return;
  if (alone) {
    const same = known?.id === maskHeld(photoId)?.id;
    useMaskView.setState(({ alone: is }) => ({ alone: same ? !is : true }));
  }
}

/** Where a new gradient goes: in the middle of the photo. */
const FRESH: Record<'linear' | 'radial', AreaShape> = {
  linear: { kind: 'linear', line: { x1: 0.5, y1: 0.35, x2: 0.5, y2: 0.65 } },
  radial: {
    kind: 'radial',
    rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    feather: 50,
  },
};

/** Puts in a gradient, picked, its handles on the photo. */
export const addGradient = (
  photoId: string,
  kind: 'linear' | 'radial',
  op: AreaOp,
) => void addMaskShape(photoId, FRESH[kind], op);

/** Opens the refining of the mask's edge: the part picked when that is one, else all there is by now. */
export function refineHeld(photoId: string) {
  const hold = maskHeld(photoId);
  if (!hold) return;
  setMaskHold({
    refining: true,
    row: hold.row?.role === 'edge' ? hold.row : null,
  });
  takeTool(photoId, REFINE_TOOL);
}

/** Whether there is something of the mask, and whether it can be changed. */
export function maskState(photo: Photo, id: string) {
  const mask = maskOfLayer(photo, id);
  const step = stepOf(photo, id);
  return {
    mask,
    rows: mask ? maskRows(mask) : [],
    locked: !!step && isStepLocked(photo, step),
  };
}
