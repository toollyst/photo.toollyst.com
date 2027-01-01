import { layerKindOf } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, groupSteps, inGroup, stepOf } from '../read';
import { BITMAP_TOOL } from '../retouch/bake';
import { isLayerLocked, removeLayers } from './layer-list';
import { type LayerNode, layerTree } from './layer-tree';

/*
 * Layers that do nothing taken away together (Photoshop's Delete › Hidden
 * Layers and Delete All Empty Layers), but for those something else still
 * needs: what is kept is told, with why.
 */

export type Untidy = 'empty' | 'hidden';

export type Tidied = {
  /** The layers to take away, by their ids in the list. */
  ids: string[];
  /** Those that would go, were it not for this. */
  kept: { id: string; why: 'locked' | 'used' | 'comp' }[];
};

/** Whether a thing draws nothing: no letter, no point, no stroke, no picture. */
function isBlank({ toolId, values }: Step): boolean {
  const none = (value: unknown) => !Array.isArray(value) || !value.length;
  switch (layerKindOf(toolId)) {
    case 'text':
      return !String(values.text ?? '').trim();
    case 'path':
      return none(values.path);
    case 'brush':
      return none(values.strokes);
    case 'image':
      return none(values.photos);
    default:
      return toolId === BITMAP_TOOL && !values.asset;
  }
}

/** Whether nothing is on a layer, nor on the layers in it. */
const isEmpty = (photo: PhotoDocument, { id, group, step }: LayerNode) =>
  group
    ? !!group.board &&
      groupSteps(photo, id).every(
        (each) => each.toolId === BOARD_TOOL || isBlank(each),
      )
    : !!step && isBlank(step);

const isHidden = (_: PhotoDocument, { group, step }: LayerNode) =>
  (group ?? step)?.enabled === false;

/** The outermost layers that are `what`, what corrects the photo itself left out. */
function found(
  photo: PhotoDocument,
  nodes: readonly LayerNode[],
  is: (photo: PhotoDocument, node: LayerNode) => boolean,
): string[] {
  return nodes.flatMap((node) => {
    if (node.gathers === 'photo') return [];
    if (!node.gathers && is(photo, node)) return [node.id];
    return found(photo, node.inside, is);
  });
}

/** The layers of the photo that can be taken away as empty or hidden, and those that can't be. */
export function untidy(photo: PhotoDocument, what: Untidy): Tidied {
  const ids = found(
    photo,
    layerTree(photo),
    what === 'empty' ? isEmpty : isHidden,
  );
  const mine = (id: string, step: Step) =>
    step.id === id || inGroup(photo, step, id);
  const going = new Set(ids);
  const others = photo.steps.filter(
    (step) => ![...going].some((id) => mine(id, step)),
  );
  const said = JSON.stringify(others.map(({ values }) => values));
  const kept: Tidied['kept'] = [];
  for (const id of ids) {
    const names = [
      id,
      ...photo.steps.flatMap((step) => (mine(id, step) ? [step.id] : [])),
    ];
    const why = isLayerLocked(photo, id)
      ? 'locked'
      : names.some((name) => said.includes(name))
        ? 'used'
        : what === 'hidden' &&
            photo.comps?.some(
              ({ uses, visibility }) =>
                uses.visibility && names.some((name) => visibility[name]),
            )
          ? 'comp'
          : null;
    if (!why) continue;
    kept.push({ id, why });
    going.delete(id);
  }
  return { ids: [...going], kept };
}

/** Takes those away, one undo; the result is how many went. Null when there are none. */
export function tidyLayers(
  photo: PhotoDocument,
  what: Untidy,
): Edit<number> | null {
  const { ids } = untidy(photo, what);
  const made = ids.length ? removeLayers(photo, ids) : null;
  if (!made) return null;
  const { selection } = photo;
  const stays =
    selection.kind === 'step'
      ? made.steps.some(({ id }) => id === selection.stepId)
      : selection.kind !== 'group' ||
        made.steps.some((step) =>
          inGroup(photo, stepOf(photo, step.id) ?? step, selection.groupId),
        );
  return {
    ...made,
    label: what === 'empty' ? 'Remove empty layers' : 'Remove hidden layers',
    selection: stays ? selection : { kind: 'output' },
    result: ids.length,
  };
}
