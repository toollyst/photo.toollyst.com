import type { FormValues } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, boardOf } from '../read';

/*
 * A text's look in one word, as a beginner picks it: plain, with a drop
 * shadow, on a box, or glowing. Each is made of values text and layers
 * already have: the text's own `shadow` and `background`, and the outer glow
 * of the layer (board) it is on. Picking one sets all of them, as one edit.
 */

export type TextLook = 'plain' | 'shadow' | 'box' | 'glow';

export const TEXT_LOOKS: readonly TextLook[] = [
  'plain',
  'shadow',
  'box',
  'glow',
];

/** The box behind boxed text: a near-black that suits any photo. */
export const TEXT_BOX_COLOR = '#141313';
/** The glow around glowing text: warm white, soft and wide. */
const GLOW = {
  styleGlowColor: '#ffd6aa',
  styleGlowOpacity: 90,
  styleGlowSize: 3,
};

const TEXT_TOOL = 'layer:text';

const textStep = (photo: PhotoDocument, stepId: string) => {
  const step = photo.steps.find((each) => each.id === stepId);
  return step?.toolId === TEXT_TOOL ? step : undefined;
};

/** The layer's own step (its opacity, blend, mask and style), if on one. */
const boardStepOf = (photo: PhotoDocument, step: Step) => {
  const board = boardOf(photo, step);
  return board
    ? photo.steps.find(
        (each) => each.groupId === board.id && each.toolId === BOARD_TOOL,
      )
    : undefined;
};

/** A text step's look, or null when the step is not text. */
export function textLookOf(
  photo: PhotoDocument,
  stepId: string,
): TextLook | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  if (boardStepOf(photo, step)?.values.styleGlow === true) return 'glow';
  const background = step.values.background;
  if (typeof background === 'string' && background !== 'transparent') {
    return 'box';
  }
  return step.values.shadow === true ? 'shadow' : 'plain';
}

/**
 * Gives a text step one of the looks: its shadow and box, and its layer's
 * glow, set together. Null when the step is not text, it already looks so,
 * or it glows but is on no layer to glow from.
 */
export function setTextLook(
  photo: PhotoDocument,
  stepId: string,
  look: TextLook,
): Edit | null {
  const step = textStep(photo, stepId);
  if (!step || textLookOf(photo, stepId) === look) return null;
  const board = boardStepOf(photo, step);
  if (look === 'glow' && !board) return null;
  const text: FormValues = {
    shadow: look === 'shadow',
    background: look === 'box' ? TEXT_BOX_COLOR : 'transparent',
  };
  const layer: FormValues =
    look === 'glow' ? { styleGlow: true, ...GLOW } : { styleGlow: false };
  return {
    label: 'Text style',
    steps: photo.steps.map((each) =>
      each.id === step.id
        ? { ...each, values: { ...each.values, ...text } }
        : each.id === board?.id
          ? { ...each, values: { ...each.values, ...layer } }
          : each,
    ),
    selection: photo.selection,
    result: undefined,
  };
}
