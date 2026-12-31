import { NINE_SLICE_GUIDES } from '../../core/place/nine-slice';
import { FULL_PLACEMENT } from '../../core/place/placement';
import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Another layer drawn again, as Illustrator's symbol instances and
 * Photoshop's linked smart objects are: change the original (hidden or
 * not) and every instance changes. Its job carries the original's jobs,
 * so a change to it is a change to this step. Its overrides recolor parts
 * of the original in this instance alone (Illustrator's dynamic symbols);
 * its 9-slice guides keep the corners' size when it is scaled.
 */
export const instance = defineLayer({
  kind: 'instance',
  label: 'Instance',
  description:
    'Draws another layer again, as Illustrator’s symbol instances and Photoshop’s linked smart objects do: change the original and every instance changes. Its placement moves, scales, turns or bends the copy.',
  role: 'pixel',
  content: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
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
      hint: 'Where the copy goes: what is in `source` lands in it.',
      default: FULL_PLACEMENT,
    }),
    source: prop.transform({
      label: 'Original’s box',
      hint: 'Where the original is: what is there lands in the placement. The whole picture: the placement moves the whole picture the original is on.',
      default: FULL_PLACEMENT,
      visible: () => false,
    }),
    aspect: prop.number({
      label: 'Shape of the picture',
      hint: 'Width over height of the picture its boxes were measured on; 0 when it has no original’s box.',
      default: 0,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      visible: () => false,
    }),
    nineSlice: prop.boolean({
      label: '9-slice scaling',
      hint: 'Scaled, the corners keep their size, the edges stretch one way and the middle both: frames, buttons and rounded boxes keep their look.',
      default: false,
    }),
    slices: prop.rect({
      elsewhere: true,
      label: '9-slice guides',
      hint: 'The middle cell, 0–1 of the part of the original with something on it: the corners are what lies outside it.',
      default: NINE_SLICE_GUIDES,
      visible: (values) => values.nineSlice === true,
    }),
    overrides: prop.overrides({
      label: 'Overrides',
      hint: 'What this instance draws differently (Illustrator’s dynamic symbols): a part of the original (its stepId) and the values it takes here, its fill, stroke, opacity and look; the rest follows the original.',
      default: [],
      visible: () => false,
    }),
  },
});
