import { prop } from '../../schema';
import { defineLayer } from '../define';

const tilted = (values: Record<string, unknown>) => values.angle !== 0;

export const transform = defineLayer({
  kind: 'transform',
  label: 'Rotate and flip',
  description:
    'Turns the image in quarter turns, mirrors it or straightens it.',
  role: 'geometry',
  props: {
    rotate: prop.select({
      label: 'Rotate',
      default: 0,
      options: [
        { value: 0, label: '0°' },
        { value: 90, label: '90°' },
        { value: 180, label: '180°' },
        { value: 270, label: '270°' },
      ],
    }),
    flipH: prop.boolean({ label: 'Flip horizontally', default: false }),
    flipV: prop.boolean({ label: 'Flip vertically', default: false }),
    angle: prop.number({
      label: 'Straighten',
      default: 0,
      min: -45,
      max: 45,
      step: 0.1,
      unit: '°',
      slider: true,
    }),
    edges: prop.select({
      label: 'Edges',
      hint: 'Straightening leaves empty corners. Crop them off or grow the canvas.',
      default: 'crop',
      options: [
        { value: 'crop', label: 'Crop to fill' },
        { value: 'expand', label: 'Expand canvas' },
      ],
      visible: tilted,
    }),
    background: prop.color({
      label: 'Corner color',
      default: 'transparent',
      alpha: true,
      visible: (values) => tilted(values) && values.edges === 'expand',
    }),
  },
});
