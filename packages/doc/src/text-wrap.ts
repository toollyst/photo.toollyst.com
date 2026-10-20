import {
  getLayerSpec,
  isWrapping,
  type LayerData,
  layerKindOf,
  materialize,
  type WrapObject,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { isStepLocked, isStepOn } from './read';

/*
 * Illustrator's Text Wrap: a shape, picture or text with Text wrap on
 * pushes the area type under it aside (`textWrap`, its offset, or inside
 * it). The text learns of them as its job is made (`jobOf`): the layers
 * above it that wrap, as they draw, in its `wrapAround`.
 */

/** Whether text flows in its box: free, wrapped and laid in once. */
const flows = (props: Record<string, unknown>) =>
  props.position === 'free' && props.fit === 'wrap' && props.repeat !== true;

/** The layers above `step` with Text wrap on, shown, as its text wraps around them. */
export function wrapsFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
): WrapObject[] {
  const at = photo.steps.findIndex((each) => each.id === step.id);
  if (at < 0) return [];
  return photo.steps.slice(at + 1).flatMap((above): WrapObject[] => {
    if (above.values.textWrap !== true || !isStepOn(photo, above)) return [];
    const tool = getTool(above.toolId);
    const [layer] = tool ? materialize(tool, above) : [];
    if (!layer || layer.props.textWrap !== true) return [];
    return [
      {
        kind: layer.kind,
        props: layer.props,
        offset: Number(layer.props.textWrapOffset) || 0,
        invert: layer.props.textWrapInvert === true,
      },
    ];
  });
}

/** A step's layers with what its text wraps around filled in (text alone, flowing in its box). */
export function withWraps(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  layers: LayerData[],
): LayerData[] {
  const [text] = layers;
  if (text?.kind !== 'text' || !flows(text.props)) return layers;
  const wraps = wrapsFor(photo, step);
  if (!wraps.length) return layers;
  return [
    { ...text, props: { ...text.props, wrapAround: wraps } },
    ...layers.slice(1),
  ];
}

/**
 * Object › Text Wrap: Make (`on`) or Release on the layers `ids` that
 * can wrap (shapes, paths, pictures, text: a layer's group id takes what
 * is on it), with its offset (% of the photo's shorter side) and whether
 * the text goes inside. Locked ones are left alone. One undo; null when
 * nothing changes.
 */
export function setTextWrap(
  photo: PhotoDocument,
  ids: readonly string[],
  { on, offset, invert }: { on: boolean; offset?: number; invert?: boolean },
): Edit | null {
  const picked = new Set(ids);
  let changed = false;
  const steps = photo.steps.map((step) => {
    if (!picked.has(step.id) && !(step.groupId && picked.has(step.groupId))) {
      return step;
    }
    const kind = layerKindOf(step.toolId);
    const spec = kind ? getLayerSpec(kind) : undefined;
    if (!spec || !isWrapping(spec) || isStepLocked(photo, step)) return step;
    const values: Record<string, unknown> = {
      ...step.values,
      textWrap: on,
      ...(offset === undefined
        ? {}
        : { textWrapOffset: Math.max(0, Math.min(20, offset)) }),
      ...(invert === undefined ? {} : { textWrapInvert: invert }),
    };
    if (
      ['textWrap', 'textWrapOffset', 'textWrapInvert'].every(
        (key) => values[key] === step.values[key],
      )
    ) {
      return step;
    }
    changed = true;
    return { ...step, values };
  });
  if (!changed) return null;
  return {
    label: on ? 'Make text wrap' : 'Release text wrap',
    steps,
    selection: photo.selection,
    result: undefined,
  };
}
