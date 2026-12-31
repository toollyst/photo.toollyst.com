import { askedOfRow, layerName, type MaskRow, unitLayer } from '@photo/doc';
import { msg, type Photo, type Thing, type Translate } from '@photo/editor';
import type { AreaShape } from '@photo/engine';
import {
  BlendIcon,
  BoxIcon,
  BrushIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  CloudSunIcon,
  LassoIcon,
  LayersIcon,
  type LucideIcon,
  MountainIcon,
  PaintbrushVerticalIcon,
  PipetteIcon,
  ScissorsIcon,
  SparklesIcon,
  SquareDashedIcon,
  SquareUserIcon,
  TextSearchIcon,
  UsersIcon,
} from 'lucide-react';

import { areaShape } from '../../../shared/lib/area-name';

/*
 * What the parts of a mask are called in its list, and their signs: by what
 * was drawn, or what was looked for, however they are kept.
 */

const NAMES: Partial<Record<AreaShape['kind'], string>> = {
  linear: msg('Linear gradient'),
  radial: msg('Radial gradient'),
  paint: msg('Brush'),
  quick: msg('Quick selection'),
};

const ICONS: Partial<Record<AreaShape['kind'], LucideIcon>> = {
  linear: BlendIcon,
  radial: CircleDotDashedIcon,
  paint: BrushIcon,
  quick: PaintbrushVerticalIcon,
  rect: SquareDashedIcon,
  ellipse: CircleDashedIcon,
  lasso: LassoIcon,
  subject: SquareUserIcon,
  sky: CloudSunIcon,
  people: UsersIcon,
  object: BoxIcon,
  named: TextSearchIcon,
  color: PipetteIcon,
  range: PipetteIcon,
  depth: MountainIcon,
  layer: LayersIcon,
};

/** What a row is of: what it was looked for by, else the shape there is. */
function ofRow(row: MaskRow): AreaShape {
  const asked = askedOfRow(row);
  if (asked) return asked;
  const { shape } = row;
  const [part, more] = shape.kind === 'moved' ? shape.area.parts : [];
  return part && !more ? part.shape : shape;
}

/** All but a thing, as that thing. */
function insideOf(shape: AreaShape): AreaShape {
  return shape.kind === 'area' &&
    shape.area.invert &&
    shape.area.parts.length === 1
    ? shape.area.parts[0].shape
    : shape;
}

export function rowName(photo: Photo, row: MaskRow, t: Translate): string {
  if (row.role === 'edge') return t('Refined edge');
  if (row.role === 'brush') return t('Brush');
  const shape = ofRow(row);
  const own = insideOf(shape);
  const outside = row.outside !== (own !== shape);
  if (own.kind === 'layer') {
    const step = unitLayer(photo, own.id);
    return step
      ? t('Shape of {name}', { name: t(layerName(photo, step)) })
      : t('Shape of a layer');
  }
  // In a person's own words.
  if (own.kind === 'named') {
    const { words } = own;
    return outside ? t('All but {name}', { name: words }) : words;
  }
  const name = areaShape({
    parts: [{ op: 'add', shape: own }],
    feather: 0,
    invert: outside,
  });
  if (name) return t(name);
  const plain =
    NAMES[own.kind] ??
    areaShape({
      parts: [{ op: 'add', shape: own }],
      feather: 0,
      invert: false,
    }) ??
    msg('Selected part');
  return outside ? t('All but {name}', { name: t(plain) }) : t(plain);
}

export const rowIcon = (row: MaskRow): LucideIcon =>
  row.role === 'edge'
    ? SparklesIcon
    : row.role === 'brush'
      ? BrushIcon
      : (ICONS[insideOf(ofRow(row)).kind] ?? ScissorsIcon);

/** What finds a row's thing again; null for one that was drawn, or whose question isn't known. */
export function rowThing(
  row: MaskRow,
): { thing: Thing; asked: AreaShape } | null {
  const asked = row.role === 'part' ? askedOfRow(row) : null;
  if (!asked) return null;
  const own = insideOf(asked);
  const things: Partial<Record<AreaShape['kind'], Thing>> = {
    subject: own === asked ? 'subject' : 'background',
    sky: 'sky',
    people: 'people',
    object: 'object',
    named: 'named',
    color: 'color',
    // From the photo's colors too: no model finds its edges.
    quick: 'color',
    range: 'color',
    depth: 'depth',
    focus: 'focus',
  };
  const thing = things[own.kind];
  return thing ? { thing, asked: own } : null;
}
