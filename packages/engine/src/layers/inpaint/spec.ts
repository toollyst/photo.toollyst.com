import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SAMPLE_PROP, samplesBelow } from '../retouch';

/**
 * The area to fill is the layer's mask, so whatever can make a mask (a
 * frame, brush strokes, the subject, and selections and paths as they come)
 * can say what to remove. It is filled by the erase model (Remove) or from
 * the texture around it, with nothing to download (Content-Aware Fill).
 */
export const inpaint = defineLayer({
  kind: 'inpaint',
  label: 'Content-aware fill',
  description:
    'Removes what is in the masked area, filling it from the picture around it. Set the area with the mask: a rectangle, an ellipse or brush strokes.',
  role: 'pixel',
  retouch: true,
  seesThrough: samplesBelow,
  overlay: true,
  maskIsInput: true,
  props: {
    fill: prop.select({
      label: 'Fill with',
      hint: 'The model draws what was behind it, large areas too; it is downloaded once. Texture repeats what is around it. Smooth runs the wall, the paper or the sky round it on, at once. Another photo shows what it has there: a shot of the same scene. Less a reflection, what shows soft over it in a glass is taken off.',
      options: [
        { value: 'texture', label: 'Texture around it' },
        { value: 'model', label: 'Remove model' },
        { value: 'smooth', label: 'Smooth from its edges' },
        { value: 'photo', label: 'Another photo' },
        { value: 'reflection', label: 'Itself, less a reflection' },
      ],
      // Fills made before the model keep theirs.
      default: 'texture',
    }),
    photos: prop.photos({
      label: 'Another shot',
      hint: 'Other shots of this scene, open too: the one that fits best is lined up, its light matched, and what it shows here is laid in.',
      default: [],
      max: 199,
      selfFirst: false,
      optional: true,
      visible: (values) => values.fill === 'photo',
    }),
    reduce: prop.number({
      label: 'Reflection taken off',
      hint: 'How much of what a glass shows over the scene is taken off. The scene behind it has to be in focus: what is soft is taken for the reflection.',
      default: 100,
      min: 0,
      max: 200,
      unit: '%',
      slider: true,
      visible: (values) => values.fill === 'reflection',
    }),
    pieces: prop.boolean({
      label: 'Long things in pieces',
      hint: 'The model fills a long thin thing, a wire, piece by piece, each at nearly the photo’s own size.',
      // Fills made before keep theirs, whole.
      default: false,
      visible: () => false,
    }),
    detail: prop.number({
      label: 'Texture from around',
      hint: 'How much of the photo’s own stone, leaves or grain round it goes over what the model drew, which is soft up close. 0 is the drawing alone.',
      // Those filled before keep theirs.
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.fill === 'model',
    }),
    around: prop.number({
      label: 'Look around',
      hint: 'How far around the area the texture fill takes texture from, in times its size. The model picks its own.',
      default: 2,
      min: 0.5,
      max: 6,
      step: 0.5,
      unit: '×',
      slider: true,
      visible: ({ fill }) => fill === 'texture' || fill === 'model',
    }),
    sampling: prop.select({
      label: 'Sampling area',
      hint: 'Where the texture fill takes texture from: all around the area, only where you paint, or around it but not where you paint. The model picks its own.',
      options: [
        { value: 'auto', label: 'All around' },
        { value: 'include', label: 'Only where painted' },
        { value: 'exclude', label: 'Not where painted' },
      ],
      default: 'auto',
      visible: (values) => values.fill === 'texture',
    }),
    samplingStrokes: prop.strokes({
      label: 'Sampling strokes',
      hint: 'Paint on the photo where the fill takes texture from, or where it must not.',
      default: [],
      visible: (values) =>
        values.fill === 'texture' && values.sampling !== 'auto',
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number gives another fill.',
      default: 1,
      min: 1,
      max: 99,
      step: 1,
      visible: (values) => values.fill === 'texture',
    }),
    sample: SAMPLE_PROP,
  },
});
