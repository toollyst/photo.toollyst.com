import { TREES } from '../../core/drawn/tree';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';
import { treeVector } from './vector';

const LABELS: Readonly<Record<(typeof TREES)[number], string>> = {
  oak: 'Oak',
  maple: 'Maple',
  birch: 'Birch',
  poplar: 'Poplar',
  cherry: 'Cherry blossom',
  willow: 'Willow',
  pine: 'Pine',
  spruce: 'Spruce',
  palm: 'Palm',
  bamboo: 'Bamboo',
  shrub: 'Shrub',
  bare: 'Bare tree',
};

const amount = (label: string, hint?: string) =>
  prop.number({
    label,
    ...(hint ? { hint } : {}),
    default: 50,
    min: 0,
    max: 100,
    slider: true,
  });
const mine = ({ colors }: Record<string, unknown>) => colors === 'mine';

export const tree = defineLayer({
  kind: 'tree',
  label: 'Tree',
  description:
    'Grows a tree from a number, as Photoshop’s Render › Tree does, in outlines that stay sharp at any size: an oak, a maple, a birch, a poplar, a cherry in blossom, a willow, a pine, a spruce, a palm, bamboo, a shrub or a bare tree. It stands on the foot of its box.',
  role: 'pixel',
  content: true,
  overlay: true,
  variants: 'species',
  vector: treeVector,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    species: prop.select({
      label: 'Tree',
      default: 'oak',
      options: TREES.map((value) => ({ value, label: LABELS[value] })),
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number grows another tree of the kind.',
      default: 1,
      min: 1,
      max: 9999,
    }),
    leaves: amount('Foliage'),
    leafSize: amount('Leaf size'),
    branches: amount('Branches'),
    spread: amount('Spread', 'How far its branches reach.'),
    thickness: amount('Thickness', 'How thick its trunk and branches are.'),
    light: prop.number({
      heading: DIAL,
      label: 'Light from',
      hint: 'Where the light comes from, counterclockwise from the right.',
      default: 120,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
    }),
    colors: prop.select({
      label: 'Coloring',
      default: 'own',
      options: [
        { value: 'own', label: 'Its own' },
        { value: 'mine', label: 'Chosen by you' },
      ],
    }),
    bark: prop.color({ label: 'Bark', default: '#5b4636', visible: mine }),
    leafFrom: prop.color({
      label: 'Leaves in the shade',
      default: '#2f5d27',
      visible: mine,
    }),
    leafTo: prop.color({
      label: 'Leaves in the light',
      default: '#7fa53c',
      visible: mine,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'The box it grows in: it stands on its foot, as tall as fits.',
      default: { x: 0.25, y: 0.1, width: 0.5, height: 0.8, rotation: 0 },
    }),
  },
});
