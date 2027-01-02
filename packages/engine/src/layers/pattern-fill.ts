import type { Fill, PatternArtwork } from '../core/paint/paint-geometry';
import { PATTERN_TILINGS } from '../core/paint/pattern-tiling';
import { prop } from '../schema';
import { PATTERN_OPTIONS } from './pattern/spec';

/*
 * Illustrator's pattern swatches as a fill: a shape or path filled with a
 * built-in pattern in its fill color over a background, its size a share
 * of the picture's shorter side, turned, starting at the box's corner so it
 * moves and turns with the artwork. Shapes and paths both take these. Or
 * a pattern of artwork (Object › Pattern › Make): another layer, drawn as
 * it is (usually hidden, the swatch's art), repeated by a tile type
 * (`core/paint/pattern-tiling.ts`); change that layer and every fill with it
 * changes. Or a picture (an asset), repeated the same ways.
 */

type Values = Record<string, unknown>;

/** Whether `values` fill with a pattern. */
export const patterned = (values: Values) => values.fillStyle === 'pattern';

/** The fill type's choices shapes and paths have. */
export const FILL_STYLE_OPTIONS = [
  { value: 'solid', label: 'Color' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'radial', label: 'Radial' },
  { value: 'reflected', label: 'Reflected' },
  { value: 'angle', label: 'Angle' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'freeform', label: 'Freeform' },
  { value: 'pattern', label: 'Pattern' },
];

/**
 * Whether a vector file can say the fill: a pattern, a freeform gradient
 * and one round a middle or in squares are pixels there (a picture).
 */
export const fillIsVector = (values: Values) =>
  !['pattern', 'freeform', 'angle', 'diamond'].includes(
    String(values.fillStyle),
  );

/** How far a pattern is moved from where it starts. */
const shift = (label: string, visible: (values: Values) => boolean) =>
  prop.number({
    label,
    hint: 'Moves the pattern, as % of one repeat.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

/** The settings a pattern fill adds, shown when `shows` and the fill is a pattern. */
export function patternFillProps(
  shows: (values: Values) => boolean = () => true,
) {
  const visible = (values: Values) => shows(values) && patterned(values);
  // Artwork and a picture repeat the same ways.
  const ofArt = (values: Values) =>
    visible(values) &&
    (values.fillPattern === 'art' || values.fillPattern === 'image');
  const bricks = (values: Values) =>
    ofArt(values) && String(values.fillPatternTile).startsWith('brick');
  return {
    fillPattern: prop.select({
      label: 'Pattern',
      default: 'dots',
      options: [
        ...PATTERN_OPTIONS,
        { value: 'art', label: 'Artwork' },
        { value: 'image', label: 'Picture' },
      ],
      visible,
    }),
    fillPatternImage: prop.asset({
      label: 'Pattern picture',
      hint: 'The picture the pattern repeats, kept with the photo; one repeat is the pattern size wide.',
      default: '',
      visible: () => false,
    }),
    fillPatternArt: prop.text({
      label: 'Pattern artwork',
      hint: 'The stepId or layer id of the layer the pattern repeats. Change that layer and every fill made of it changes.',
      default: '',
      maxLength: 64,
      visible: () => false,
    }),
    fillPatternTile: prop.select({
      label: 'Tile type',
      default: 'grid',
      options: PATTERN_TILINGS.map((value) => ({
        value,
        label: TILE_LABELS[value],
      })),
      visible: ofArt,
    }),
    fillPatternOffset: prop.select({
      label: 'Brick offset',
      default: '1/2',
      options: ['1/2', '1/3', '1/4', '1/5'].map((value) => ({
        value,
        label: value,
      })),
      visible: bricks,
    }),
    fillPatternGapX: prop.number({
      label: 'Space across',
      hint: 'Between copies, as % of the artwork’s width; below 0 they overlap.',
      default: 0,
      min: -90,
      max: 400,
      unit: '%',
      slider: true,
      visible: ofArt,
    }),
    fillPatternGapY: prop.number({
      label: 'Space down',
      hint: 'Between copies, as % of the artwork’s height; below 0 they overlap.',
      default: 0,
      min: -90,
      max: 400,
      unit: '%',
      slider: true,
      visible: ofArt,
    }),
    fillPatternBackground: prop.color({
      label: 'Pattern background',
      default: 'transparent',
      alpha: true,
      visible,
    }),
    fillPatternSize: prop.number({
      of: 'short',
      label: 'Pattern size',
      hint: 'How wide one repeat is, as % of the picture’s shorter side.',
      default: 5,
      // A tile of a few pixels on a 16384 px side (RT-180; was 0.5%).
      min: 0.01,
      // Artwork of a banner, as wide as it was drawn.
      max: 1000,
      sliderMin: 0.5,
      sliderMax: 100,
      step: 0.1,
      unit: '%',
      slider: true,
      visible,
    }),
    fillPatternAngle: prop.number({
      label: 'Pattern angle',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible,
    }),
    fillPatternX: shift('Shift across', visible),
    fillPatternY: shift('Shift down', visible),
  };
}

const TILE_LABELS: Record<(typeof PATTERN_TILINGS)[number], string> = {
  grid: 'Grid',
  'brick-row': 'Brick by row',
  'brick-column': 'Brick by column',
  'hex-column': 'Hex by column',
  'hex-row': 'Hex by row',
};

/**
 * A fill with its pattern's artwork found (`art`, by id, as the renderer
 * has the layers a layer draws); as it is when it repeats no artwork.
 */
export function withArtwork(
  fill: Fill,
  art?: (id: string) => PatternArtwork | null,
): Fill {
  if (fill.type !== 'pattern' || !fill.art) return fill;
  return { ...fill, artwork: art?.(fill.art) ?? null };
}

/** The keys a pattern fill keeps, for what copies or compares a fill. */
export const PATTERN_FILL_KEYS = Object.keys(patternFillProps());
