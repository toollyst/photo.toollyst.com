import { prop } from '../schema';

const scoped = (values: Record<string, unknown>) => values.scope !== 'all';

/**
 * Props for layers that can work on part of the image: everywhere, inside a
 * frame or outside it. Layers that use them declare `handles` on `area`.
 */
export const REGION_PROPS = {
  scope: prop.select({
    label: 'Apply to',
    default: 'all',
    options: [
      { value: 'all', label: 'Everywhere' },
      { value: 'inside', label: 'Inside' },
      { value: 'outside', label: 'Outside' },
    ],
  }),
  area: prop.rect({
    label: 'Frame',
    free: 'anywhere',
    hint: 'Drag the frame on the photo.',
    default: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
    visible: scoped,
  }),
  shape: prop.select({
    label: 'Shape',
    default: 'rect',
    options: [
      { value: 'rect', label: 'Rectangle' },
      { value: 'ellipse', label: 'Ellipse' },
    ],
    visible: scoped,
  }),
  feather: prop.number({
    of: 'short',
    label: 'Soft edge',
    default: 0,
    min: 0,
    // Photoshop's Feather goes to 1000 px.
    max: 100,
    sliderMax: 30,
    step: 0.5,
    unit: '%',
    slider: true,
    visible: scoped,
  }),
};

export type RegionValues = {
  scope: string;
  area: { x: number; y: number; width: number; height: number };
  shape: string;
  feather: number;
};
