import { prop } from '../schema';

/*
 * Illustrator's Text Wrap: a layer in a box that pushes area type and
 * threaded text under it aside, `textWrapOffset` off its outline, or
 * keeps it inside (`textWrapInvert`). Every content layer with a box takes
 * these (`layerSchema`); the text reads them as the document fills its
 * `wrapAround` (`layers/text/wrap.ts`).
 */

const wraps = (values: Record<string, unknown>) => values.textWrap === true;

export const WRAP_PROPS = {
  textWrap: prop.boolean({
    label: 'Text wrap',
    hint: 'Area text under this layer flows around it (Illustrator’s Text Wrap).',
    default: false,
  }),
  textWrapOffset: prop.number({
    of: 'short',
    label: 'Wrap offset',
    hint: 'How far the text keeps from it, as % of the photo’s shorter side.',
    default: 1,
    min: 0,
    max: 20,
    step: 0.1,
    unit: '%',
    slider: true,
    visible: wraps,
  }),
  textWrapInvert: prop.boolean({
    label: 'Wrap inside',
    hint: 'The text flows inside it instead.',
    default: false,
    visible: wraps,
  }),
};
