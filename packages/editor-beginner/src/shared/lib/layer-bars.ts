import type { Photo } from '@photo/editor';
import {
  BOARD_TOOL,
  type PhotoDocument,
  type Step,
} from '@photo/engine-director';
import type { ComponentType } from 'react';

/**
 * What a bar works on: a step (a text, a shape, a tool…), or `null` for the
 * photo itself.
 */
export type BarTarget = Step | null;

/** What a bar is handed: the photo (as the editor keeps it) and its target. */
export type LayerBarProps = { photo: Photo; step: BarTarget };

/**
 * A bar floating beside the selection, for one kind of thing: text, a
 * shape, the photo… `when` says whether it is the bar for the target; the
 * first registered bar that says so is shown, so a catch-all goes last.
 */
export type LayerBarDefinition = {
  id: string;
  when: (step: BarTarget, photo: Photo) => boolean;
  Bar: ComponentType<LayerBarProps>;
  /**
   * Where it floats: beside its item on the photo (the default), or over
   * the dock, like Looks and Adjust, for what works on the whole photo.
   */
  at?: 'item' | 'dock';
};

export const defineLayerBar = (bar: LayerBarDefinition): LayerBarDefinition =>
  bar;

let registered: LayerBarDefinition[] = [];

/** Sets the bars, in the order they are asked. */
export function registerLayerBars(bars: LayerBarDefinition[]) {
  registered = bars;
}

/** The bars registered, in the order they are asked. */
export const layerBars = (): readonly LayerBarDefinition[] => registered;

/** The bar for a target: the first registered one that takes it. */
export const layerBarFor = (
  step: BarTarget,
  photo: Photo,
): LayerBarDefinition | null =>
  registered.find((bar) => bar.when(step, photo)) ?? null;

/**
 * What the selection's bar works on, or `undefined` when there is no bar
 * (nothing selected). The photo (the bottom layer) and a look on it are the
 * photo; a layer with one thing on it is that thing, as people see it.
 */
export function barTarget(photo: PhotoDocument): BarTarget | undefined {
  const { selection } = photo;
  if (selection.kind === 'source') return null;
  if (selection.kind === 'output') return undefined;
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    if (group?.quick) return null;
    if (!group?.board) return undefined;
    return single(photo, group.id) ?? boardStep(photo, group.id);
  }
  const step = photo.steps.find((each) => each.id === selection.stepId);
  if (!step) return undefined;
  if (step.groupId && photo.groups[step.groupId]?.quick) return null;
  if (step.toolId === BOARD_TOOL && step.groupId) {
    return single(photo, step.groupId) ?? step;
  }
  return step;
}

/** The only thing on a layer, if it holds just one. */
function single(photo: PhotoDocument, groupId: string): Step | undefined {
  const on = photo.steps.filter(
    (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
  );
  return on.length === 1 ? on[0] : undefined;
}

const boardStep = (photo: PhotoDocument, groupId: string) =>
  photo.steps.find(
    (step) => step.groupId === groupId && step.toolId === BOARD_TOOL,
  );
