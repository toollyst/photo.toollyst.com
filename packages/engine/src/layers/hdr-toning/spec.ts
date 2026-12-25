import { prop } from '../../schema';
import { defineLayer } from '../define';

const range = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const hdrToning = defineLayer({
  kind: 'hdr-toning',
  label: 'HDR toning',
  description:
    'Photoshop’s HDR Toning on one photo: flattens the light of large areas and brings their detail out, for the look of a merged HDR.',
  role: 'pixel',
  keepsScene: true,
  props: {
    // Photoshop's Edge Glow radius is 1–500 px (RT-180; was 0.2–20%).
    radius: prop.number({
      label: 'Radius',
      hint: 'How large an area counts as one light, as a share of the short side.',
      default: 3,
      min: 0.005,
      max: 50,
      sliderMin: 0.2,
      sliderMax: 20,
      step: 0.1,
      unit: '%',
      of: 'short',
      slider: true,
    }),
    strength: prop.number({
      label: 'Strength',
      hint: 'How closely the areas keep to edges: high leaves fewer halos.',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
    gamma: prop.number({
      label: 'Gamma',
      hint: 'Under 1 flattens the light between bright and dark areas; over 1 deepens it.',
      default: 0.7,
      min: 0.1,
      max: 2,
      step: 0.01,
      slider: true,
    }),
    exposure: prop.number({
      label: 'Exposure',
      default: 0,
      min: -5,
      max: 5,
      step: 0.05,
      unit: 'EV',
      slider: true,
    }),
    detail: prop.number({
      label: 'Detail',
      hint: 'How much stronger the small detail comes back.',
      default: 30,
      min: -100,
      max: 300,
      unit: '%',
      slider: true,
    }),
    shadow: range('Shadows', 'Lifts or deepens the dark areas.'),
    highlight: range('Highlights', 'Brightens or pulls back the bright areas.'),
  },
});
