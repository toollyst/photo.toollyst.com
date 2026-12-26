import { FULL_RECT } from '../../core/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const redEye = defineLayer({
  kind: 'red-eye',
  label: 'Red eye',
  description:
    'Turns the red a flash leaves in eyes, or the shine in a pet’s, back to dark pupils. It finds the round spots inside the area.',
  role: 'pixel',
  keepsScene: true,
  props: {
    type: prop.select({
      label: 'Eyes of',
      default: 'red',
      options: [
        { value: 'red', label: 'A person (red eye)' },
        { value: 'pet', label: 'A pet (eye shine)' },
      ],
    }),
    area: prop.rect({
      label: 'Eyes',
      free: 'anywhere',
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
    catchlight: prop.boolean({
      label: 'Add catchlight',
      hint: 'A small light on the pupil, as eyes have.',
      default: true,
      visible: (values) => values.type === 'pet',
    }),
  },
  handles: { type: 'rect', prop: 'area' },
});
