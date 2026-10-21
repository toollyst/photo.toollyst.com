import { FULL_PLACEMENT } from '../../core/placement';
import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Another layer drawn again, as Illustrator's symbol instances and
 * Photoshop's linked smart objects are: change the original (hidden or
 * not) and every instance changes. Its job carries the original's jobs,
 * so a change to it is a change to this step. Its overrides recolor parts
 * of the original in this instance alone (Illustrator's dynamic symbols).
 */
export const instance = defineLayer({
  kind: 'instance',
  label: 'Instance',
  description:
    'Draws another layer again, as Illustrator’s symbol instances and Photoshop’s linked smart objects do: change the original and every instance changes. Its placement moves, scales, turns or bends the copy.',
  role: 'pixel',
  content: true,
  overlay: true,
  props: {
    of: prop.text({
      label: 'Original',
      hint: 'The stepId or layer id of the layer it draws again.',
      default: '',
      maxLength: 64,
      visible: () => false,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Where the copy goes: the whole picture is where the original is.',
      default: FULL_PLACEMENT,
    }),
    overrides: prop.overrides({
      label: 'Overrides',
      hint: 'What this instance draws differently (Illustrator’s dynamic symbols): a part of the original (its stepId) and the values it takes here, its fill, stroke, opacity and look; the rest follows the original.',
      default: [],
      visible: () => false,
    }),
  },
});
