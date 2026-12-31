import { msg, type Translate } from '@photo/editor';
import type { Area, AreaShape } from '@photo/engine';

import { PART_NAMES } from './person-parts';

/** What a selection of one shape, as it was drawn or found, is called. */
const SHAPES: Partial<Record<AreaShape['kind'], string>> = {
  rect: msg('Rectangle'),
  ellipse: msg('Ellipse'),
  lasso: msg('Lasso'),
  subject: msg('Subject'),
  sky: msg('Sky'),
  people: msg('People'),
  object: msg('Object'),
  named: msg('By name'),
  color: msg('Color'),
  range: msg('Color'),
  depth: msg('Depth'),
};

/** The name of its one shape; null for several, and for all but one, unless that is the subject. */
export function areaShape({ parts, invert }: Area): string | null {
  if (parts.length !== 1) return null;
  const [{ shape }] = parts;
  if (invert) return shape.kind === 'subject' ? msg('Background') : null;
  if (shape.kind === 'area')
    return shape.area.invert ? areaShape(shape.area) : null;
  if (shape.kind === 'rect') {
    const { x, y, width, height } = shape.rect;
    if (x <= 0 && y <= 0 && x + width >= 1 && y + height >= 1) {
      return msg('Everything');
    }
  }
  if (shape.kind === 'people') {
    const [part, more] = shape.parts;
    if (part !== 'person' && !more) return PART_NAMES[part];
    return shape.person === null ? (SHAPES.people ?? null) : msg('Person');
  }
  return SHAPES[shape.kind] ?? null;
}

/** What was asked for by its name, when that is all there is of a selection: a person's own words. */
function namedAs({ parts, invert }: Area): string | null {
  const [part, more] = parts;
  return part?.shape.kind === 'named' && !more && !invert
    ? part.shape.words
    : null;
}

/** What is selected of the picture, as the column's title says it. */
export function areaName(area: Area, t: Translate): string {
  const shape = areaShape(area);
  const words = namedAs(area);
  if (words) return t('Selection · {shape}', { shape: words });
  return shape
    ? t('Selection · {shape}', { shape: t(shape) })
    : t('Selection', undefined, 'title');
}
