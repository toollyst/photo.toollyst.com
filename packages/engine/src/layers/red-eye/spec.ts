import { FULL_RECT } from '../../core/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const redEye = defineLayer({
  kind: 'red-eye',
  label: 'Red eye',
  description:
    'Turns the red a flash leaves in eyes back to dark pupils. It finds the round red spots inside the area.',
  role: 'pixel',
  props: {
    area: prop.rect({
      label: 'Eyes',
      hint: 'Drag the frame over the eyes or the face; red clothes or lights outside it stay as they are.',
      default: FULL_RECT,
    }),
    pupil: prop.number({
      label: 'Pupil size',
      hint: 'How far past the red the fix reaches.',
      unit: '%',
      min: 1,
      max: 100,
      step: 1,
      default: 50,
    }),
    darken: prop.number({
      label: 'Darken amount',
      unit: '%',
      min: 0,
      max: 100,
      step: 1,
      default: 50,
    }),
  },
  handles: { type: 'rect', prop: 'area' },
});
