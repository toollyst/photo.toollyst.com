import { prop } from '../../schema';
import { defineLayer } from '../define';

const outlined = (values: Record<string, unknown>) =>
  Number(values.strokeWidth) > 0;

export const shape = defineLayer({
  kind: 'shape',
  label: 'Shape',
  description: 'Draws a rectangle, a circle or a line over the photo.',
  role: 'pixel',
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    shape: prop.select({
      label: 'Shape',
      default: 'rect',
      options: [
        { value: 'rect', label: 'Rectangle' },
        { value: 'ellipse', label: 'Ellipse' },
        { value: 'line', label: 'Line' },
      ],
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    }),
    fill: prop.color({
      label: 'Fill',
      default: '#ffffff',
      alpha: true,
      visible: (values) => values.shape !== 'line',
    }),
    strokeWidth: prop.number({
      label: 'Outline',
      hint: 'Width of the outline, as a share of the photo’s shorter side.',
      default: 0,
      min: 0,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    stroke: prop.color({
      label: 'Outline color',
      default: '#000000',
      visible: outlined,
    }),
    radius: prop.number({
      label: 'Round corners',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: (values) => values.shape === 'rect',
    }),
  },
});
