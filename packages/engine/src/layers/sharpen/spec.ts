import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';

const fades =
  (side: 'shadowFade' | 'highlightFade') => (values: Record<string, unknown>) =>
    Number(values[side] ?? 0) > 0;

export const sharpen = defineLayer({
  kind: 'sharpen',
  label: 'Sharpen',
  description:
    'Crisper edges and detail: an unsharp mask, or Photoshop’s Smart Sharpen removing a lens or motion blur, with Reduce Noise, shadow and highlight fades and Lightroom’s Detail and Masking.',
  role: 'pixel',
  keepsScene: true,
  props: {
    remove: prop.select({
      label: 'Blur to remove',
      hint: 'The blur to undo: Gaussian is an unsharp mask; Lens and Motion undo that blur’s own shape.',
      default: 'gaussian',
      options: [
        { value: 'gaussian', label: 'Gaussian blur' },
        { value: 'lens', label: 'Lens blur' },
        { value: 'motion', label: 'Motion blur' },
      ],
    }),
    angle: prop.number({
      heading: { ...DIAL, same: 180 },
      label: 'Angle',
      hint: 'The direction the picture moved in.',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: (values) => values.remove === 'motion',
    }),
    amount: prop.number({
      label: 'Amount',
      default: 80,
      // Photoshop's Unsharp Mask and Smart Sharpen go to 500% (RT-180;
      // was 300).
      min: 0,
      max: 500,
      sliderMax: 300,
      unit: '%',
      slider: true,
    }),
    radius: prop.number({
      label: 'Radius',
      hint: 'Small values sharpen fine detail; larger ones add punch. For Lens and Motion, the blur’s own size.',
      default: 1,
      // Photoshop's Unsharp Mask takes 0.1–1000 px (RT-180; was 0.3–20).
      min: 0.1,
      max: 1000,
      sliderMin: 0.3,
      sliderMax: 20,
      step: 0.1,
      unit: 'px',
      slider: true,
    }),
    threshold: prop.number({
      label: 'Threshold',
      hint: 'Leaves smooth areas such as skin and sky alone.',
      default: 4,
      // Photoshop's Unsharp Mask threshold is 0–255 levels (RT-180; was 60).
      min: 0,
      max: 255,
      sliderMax: 60,
      slider: true,
    }),
    detail: prop.number({
      label: 'Detail',
      hint: 'At 100 edges overshoot freely, as an unsharp mask; lower holds back halos and sharpens fine texture.',
      default: 100,
      min: 0,
      max: 100,
      slider: true,
    }),
    masking: prop.number({
      label: 'Masking',
      hint: 'At 0 everything is sharpened; higher keeps it to strong edges, leaving smooth areas alone.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    noise: prop.number({
      label: 'Reduce noise',
      hint: 'Keeps the sharpening from bringing up grain.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    shadowFade: prop.number({
      label: 'Shadows fade',
      hint: 'How much less the shadows are sharpened.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    shadowTone: prop.number({
      label: 'Shadows tonal width',
      hint: 'How far up from black counts as shadow.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: fades('shadowFade'),
    }),
    highlightFade: prop.number({
      label: 'Highlights fade',
      hint: 'How much less the highlights are sharpened.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    highlightTone: prop.number({
      label: 'Highlights tonal width',
      hint: 'How far down from white counts as highlight.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: fades('highlightFade'),
    }),
  },
});
