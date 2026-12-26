import { prop } from '../../schema';
import { defineLayer } from '../define';

const given = (values: Record<string, unknown>) => !!values.keep;
const found = (values: Record<string, unknown>) => !values.keep;

/** A shadow under the subject shows on a plain or clear background. */
const casts = (values: Record<string, unknown>) =>
  values.background !== 'blur' && Number(values.shadow) > 0;

export const cutout = defineLayer({
  kind: 'cutout',
  label: 'Cutout',
  description:
    'Finds the main subject with an AI model that runs on the device, then clears, recolors or blurs the background.',
  role: 'pixel',
  heavy: (values) => !values.keep,
  props: {
    /**
     * What is kept, in place of what the model finds: a selection, its edge
     * right already, so neither sharpened nor refined here.
     */
    keep: prop.area({
      label: 'What is kept',
      hint: 'A selection to keep, all else taken away; left out, a model finds the main subject.',
      default: null,
      visible: given,
      own: true,
    }),
    fringe: prop.number({
      label: 'Color fringe',
      hint: 'Along the kept part’s soft edge, takes the colors from those fully inside: no halo of the old background.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: given,
      own: true,
    }),
    background: prop.select({
      label: 'Background',
      default: 'transparent',
      options: [
        { value: 'transparent', label: 'Transparent' },
        { value: 'color', label: 'Color' },
        { value: 'blur', label: 'Blurred' },
      ],
    }),
    color: prop.color({
      label: 'Background color',
      default: '#ffffff',
      visible: (values) => values.background === 'color',
    }),
    blur: prop.number({
      of: 'short',
      label: 'Blur strength',
      hint: 'A share of the shorter side of the image.',
      default: 2,
      // A Gaussian Blur's 0.1–1000 px (RT-180; was 0.2–10%).
      min: 0.0005,
      max: 100,
      sliderMin: 0.2,
      sliderMax: 10,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: (values) => values.background === 'blur',
    }),
    edge: prop.number({
      label: 'Edge sharpness',
      hint: 'Low keeps soft edges such as hair. High cuts cleanly.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: found,
    }),
    refine: prop.number({
      of: 'short',
      label: 'Refine edge',
      hint: 'Snaps the model’s edge to the photo’s own edges, looking this far round each pixel. A share of the shorter side; small is best.',
      default: 0,
      // Photoshop's Select and Mask radius goes to 250 px (RT-180; was 3%).
      min: 0,
      max: 25,
      sliderMax: 3,
      step: 0.05,
      unit: '%',
      slider: true,
      visible: found,
    }),
    defringe: prop.number({
      label: 'Defringe',
      hint: 'The subject’s pixels this near its edge take the colors of those farther in, so no trace of the old background rims it.',
      default: 0,
      min: 0,
      max: 50,
      unit: 'px',
      slider: true,
      visible: found,
    }),
    shadow: prop.number({
      label: 'Shadow',
      hint: 'A soft shadow under the subject, so it stands on the background instead of floating.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.background !== 'blur',
    }),
    shadowSize: prop.number({
      label: 'Shadow width',
      hint: 'A share of the subject’s width.',
      default: 90,
      min: 20,
      max: 200,
      unit: '%',
      slider: true,
      visible: casts,
    }),
    shadowSoftness: prop.number({
      label: 'Shadow softness',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: casts,
    }),
  },
});
