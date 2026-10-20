import {
  type ColorSettings,
  encodeLut,
  gamutLut,
  proofLut,
} from '@photo/engine';

/**
 * A step that shows a picture as it prints (Photoshop's Proof Colors) or
 * with what will not print in gray (Gamut Warning), by the document's color
 * settings: a color table over the whole picture, for a view only, never
 * kept in the document.
 */
export function proofStep(
  color: ColorSettings | undefined,
  show: 'colors' | 'gamut',
) {
  return {
    toolId: 'layer:lut',
    values: {
      lut: {
        name: show === 'gamut' ? 'Gamut warning' : 'Proof',
        data: encodeLut((show === 'gamut' ? gamutLut : proofLut)(color)),
      },
    },
  };
}

export { setPrinterProfile } from './lib/printer-profile';
