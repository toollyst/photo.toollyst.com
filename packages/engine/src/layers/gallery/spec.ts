import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';

type Values = Record<string, unknown>;
const effect =
  (...effects: string[]) =>
  (values: Values) =>
    effects.includes(String(values.effect ?? 'watercolor'));

const SKETCH = [
  'bas-relief',
  'chalk-charcoal',
  'conte-crayon',
  'note-paper',
  'plaster',
  'charcoal',
  'graphic-pen',
  'halftone-pattern',
  'photocopy',
  'reticulation',
  'stamp',
  'torn-edges',
];
const LIT = [
  'colored-pencil',
  'rough-pastels',
  'smudge-stick',
  'underpainting',
  'dark-strokes',
  'sprayed-strokes',
  'chalk-charcoal',
  'note-paper',
  'plaster',
  'plastic-wrap',
  'angled-strokes',
  'crosshatch',
  'bas-relief',
  'charcoal',
  'graphic-pen',
  'craquelure',
  'mosaic-tiles',
  'patchwork',
  'texturizer',
];

const option = (group: string) => (value: string, label: string) => ({
  value,
  label,
  group,
});
const artistic = option('Artistic');
const strokes = option('Brush strokes');
const sketch = option('Sketch');
const texture = option('Texture');
const distort = option('Distort');
const stylize = option('Stylize');

export const gallery = defineLayer({
  kind: 'gallery',
  label: 'Filter gallery',
  description:
    'Photoshop’s Filter Gallery: painted, drawn, sketched, textured and distorted looks made from the picture’s light, edges and colors.',
  role: 'pixel',
  variants: 'effect',
  props: {
    effect: prop.select({
      label: 'Effect',
      default: 'watercolor',
      search: true,
      options: [
        artistic('colored-pencil', 'Colored pencil'),
        artistic('cutout', 'Paper cutout'),
        artistic('dry-brush', 'Dry brush'),
        artistic('film-grain', 'Film grain'),
        artistic('fresco', 'Fresco'),
        artistic('neon-glow', 'Neon glow'),
        artistic('paint-daubs', 'Paint daubs'),
        artistic('palette-knife', 'Palette knife'),
        artistic('plastic-wrap', 'Plastic wrap'),
        artistic('poster-edges', 'Poster edges'),
        artistic('rough-pastels', 'Rough pastels'),
        artistic('smudge-stick', 'Smudge stick'),
        artistic('sponge', 'Sponge'),
        artistic('underpainting', 'Underpainting'),
        artistic('watercolor', 'Watercolor'),
        strokes('accented-edges', 'Accented edges'),
        strokes('angled-strokes', 'Angled strokes'),
        strokes('crosshatch', 'Crosshatch'),
        strokes('dark-strokes', 'Dark strokes'),
        strokes('ink-outlines', 'Ink outlines'),
        strokes('spatter', 'Spatter'),
        strokes('sprayed-strokes', 'Sprayed strokes'),
        strokes('sumi-e', 'Sumi-e'),
        sketch('bas-relief', 'Bas relief'),
        sketch('chalk-charcoal', 'Chalk & charcoal'),
        sketch('charcoal', 'Charcoal'),
        sketch('chrome', 'Chrome'),
        sketch('conte-crayon', 'Conté crayon'),
        sketch('graphic-pen', 'Graphic pen'),
        sketch('halftone-pattern', 'Halftone pattern'),
        sketch('note-paper', 'Note paper'),
        sketch('photocopy', 'Photocopy'),
        sketch('plaster', 'Plaster'),
        sketch('reticulation', 'Reticulation'),
        sketch('stamp', 'Rubber stamp'),
        sketch('torn-edges', 'Torn edges'),
        sketch('water-paper', 'Water paper'),
        texture('craquelure', 'Craquelure'),
        texture('grain', 'Grain'),
        texture('mosaic-tiles', 'Mosaic tiles'),
        texture('patchwork', 'Patchwork'),
        texture('stained-glass', 'Stained glass'),
        texture('texturizer', 'Texturizer'),
        distort('diffuse-glow', 'Diffuse glow'),
        distort('glass', 'Glass'),
        distort('ocean-ripple', 'Ocean ripple'),
        stylize('glowing-edges', 'Glowing edges'),
      ],
    }),
    size: prop.number({
      label: 'Size',
      hint: 'How big the brush, cells, tiles or ripples are.',
      default: 4,
      min: 1,
      max: 30,
      unit: 'px',
      slider: true,
    }),
    detail: prop.number({
      label: 'Detail',
      hint: 'More levels, finer edges or a stronger relief, as the effect has it.',
      default: 5,
      min: 0,
      max: 10,
      slider: true,
    }),
    strength: prop.number({
      label: 'Strength',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    angle: prop.number({
      heading: DIAL,
      label: 'Angle',
      hint: 'Where the light comes from, or which way the strokes run.',
      default: 45,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: effect(...LIT),
    }),
    ink: prop.color({
      label: 'Ink',
      hint: 'The color drawn with: the sketch’s, the glow’s or the lead between the glass.',
      default: '#000000',
      visible: effect(...SKETCH, 'neon-glow', 'stained-glass'),
    }),
    paper: prop.color({
      label: 'Paper',
      hint: 'The color drawn on, or the glow’s.',
      default: '#ffffff',
      visible: effect(...SKETCH, 'diffuse-glow'),
    }),
    texture: prop.select({
      label: 'Texture',
      default: 'canvas',
      options: [
        { value: 'brick', label: 'Brick' },
        { value: 'burlap', label: 'Burlap' },
        { value: 'canvas', label: 'Canvas' },
        { value: 'sandstone', label: 'Sandstone' },
      ],
      visible: effect('texturizer'),
    }),
    halftone: prop.select({
      label: 'Pattern',
      default: 'dot',
      options: [
        { value: 'dot', label: 'Dot' },
        { value: 'line', label: 'Line' },
        { value: 'circle', label: 'Circle' },
      ],
      visible: effect('halftone-pattern'),
    }),
    grain: prop.select({
      label: 'Grain type',
      default: 'regular',
      compass: ['horizontal', 'vertical', 'horizontal', 'vertical'],
      options: [
        { value: 'regular', label: 'Regular' },
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
        { value: 'speckle', label: 'Speckle' },
      ],
      visible: effect('grain'),
    }),
  },
});
