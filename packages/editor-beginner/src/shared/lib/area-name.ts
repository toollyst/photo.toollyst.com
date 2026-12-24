import { msg, type Translate } from '@photo/editor';
import type { Area } from '@photo/engine';

/** What a selection of one shape, as it was drawn, is called. */
const SHAPES: Partial<Record<Area['parts'][number]['shape']['kind'], string>> =
  {
    rect: msg('Rectangle'),
    ellipse: msg('Ellipse'),
    lasso: msg('Lasso'),
  };

/** The name of its one shape; null for several, all but one, or one found in the photo. */
export function areaShape({ parts, invert }: Area): string | null {
  if (parts.length !== 1 || invert) return null;
  const [{ shape }] = parts;
  if (shape.kind === 'rect') {
    const { x, y, width, height } = shape.rect;
    if (x <= 0 && y <= 0 && x + width >= 1 && y + height >= 1) {
      return msg('Everything');
    }
  }
  return SHAPES[shape.kind] ?? null;
}

/** What is selected of the picture, as the column's title says it. */
export function areaName(area: Area, t: Translate): string {
  const shape = areaShape(area);
  return shape
    ? t('Selection · {shape}', { shape: t(shape) })
    : t('Selection', undefined, 'title');
}
