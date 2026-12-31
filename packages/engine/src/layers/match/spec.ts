import { FULL_RECT } from '../../core/place/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const match = defineLayer({
  kind: 'match',
  label: 'Match color',
  description:
    'Gives this photo the colors and light of another open photo, so a set of photos looks alike.',
  role: 'pixel',
  keepsScene: true,
  props: {
    photos: prop.photos({
      label: 'Reference',
      hint: 'The photo whose colors this one takes. Open it next to this photo, then pick it here.',
      default: [],
      max: 1,
      selfFirst: false,
    }),
    layer: prop.text({
      label: 'Reference layer',
      hint: 'A layer of this photo (its id) whose colors it takes instead, where it shows: the new sky.',
      default: '',
      maxLength: 64,
      visible: () => false,
    }),
    within: prop.text({
      label: 'Measured layer',
      hint: 'A layer of this photo (its id): only the colors where it shows count for this photo, as the old sky under the sky’s mask.',
      default: '',
      maxLength: 64,
      visible: () => false,
    }),
    how: prop.select({
      label: 'Way',
      hint: 'Its colors gives the photo the reference’s average and spread of them. Its light lights the photo by how much lighter, and of what color, the reference is than what is measured: a scene as it would be under another sky.',
      default: 'colors',
      options: [
        { value: 'colors', label: 'Its colors' },
        { value: 'light', label: 'Its light' },
      ],
    }),
    referenceArea: prop.rect({
      elsewhere: true,
      label: 'Reference area',
      hint: "Only the colors inside this part of the reference count, like its sky or a face's skin.",
      default: FULL_RECT,
    }),
    area: prop.rect({
      label: 'Measured area',
      free: 'anywhere',
      hint: 'Only the colors inside this frame count for this photo; the whole photo still changes with them.',
      default: FULL_RECT,
    }),
    color: prop.number({
      label: 'Color',
      hint: "How much of the reference's color this photo takes.",
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    light: prop.number({
      label: 'Brightness',
      hint: "How much of the reference's brightness and contrast this photo takes.",
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    keepWhites: prop.boolean({
      label: 'Keep whites and blacks',
      hint: "White backgrounds and deep shadows stay as they are and don't count, so a product on white keeps its white.",
      default: true,
    }),
    neutralize: prop.boolean({
      label: 'Neutralize',
      hint: 'Takes the color cast off, with or without a reference.',
      default: false,
    }),
  },
  handles: { type: 'rect', prop: 'area' },
});
