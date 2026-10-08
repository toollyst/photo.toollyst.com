import { prop } from '../../schema';
import { defineLayer } from '../define';

export const match = defineLayer({
  kind: 'match',
  label: 'Match color',
  description:
    'Gives this photo the colors and light of another open photo, so a set of photos looks alike.',
  role: 'pixel',
  props: {
    photos: prop.photos({
      label: 'Reference',
      hint: 'The photo whose colors this one takes. Open it next to this photo, then pick it here.',
      default: [],
      max: 1,
      selfFirst: false,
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
  },
});
