import { msg, type Photo } from '@photo/editor';
import type { BlackGeneration, Intent, PrintPaper } from '@photo/engine';
import { resolveColor } from '@photo/engine';

import type { PrintShow } from '../../../shared/model/stage/print';

export const PAPER_NAMES: Record<PrintPaper, string> = {
  coated: msg('Coated paper'),
  uncoated: msg('Uncoated paper'),
  news: msg('Newsprint'),
};

/** What becomes of colors the ink has none for, by what it looks like. */
export const INTENT_NAMES: readonly (readonly [Intent, string])[] = [
  ['relative', msg('The nearest color')],
  ['perceptual', msg('Eased together')],
  ['saturation', msg('Most vivid')],
  ['absolute', msg('With the paper’s')],
];

export const BLACKS: readonly (readonly [BlackGeneration, string])[] = [
  ['none', msg('None')],
  ['light', msg('Light')],
  ['medium', msg('Moderate')],
  ['heavy', msg('Heavy')],
  ['maximum', msg('Maximum')],
];

export const SHOW_NAMES: Record<PrintShow, string> = {
  colors: msg('Print colors'),
  change: msg('What changes'),
  plates: msg('Inks'),
  over: msg('Ink total'),
};

/** What the photo is printed on, in words; a profile by its own name. */
export function pressName(photo: Photo): string {
  const color = photo.layout?.color;
  return color?.press?.name ?? PAPER_NAMES[resolveColor(color).cmyk.inks];
}
