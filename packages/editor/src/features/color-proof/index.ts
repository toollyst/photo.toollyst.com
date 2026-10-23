import {
  type ColorSettings,
  gamutLut,
  lutAsset,
  proofLut,
} from '@photo/engine';

import { addAsset, assetBlob } from '../../entities/photo';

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
  // The table is an asset named by what it holds: the same settings make
  // the same one, kept once.
  const { id, blob } = lutAsset(
    (show === 'gamut' ? gamutLut : proofLut)(color),
  );
  if (!assetBlob(id)) addAsset(blob, id);
  return {
    toolId: 'layer:lut',
    values: {
      lut: { name: show === 'gamut' ? 'Gamut warning' : 'Proof', asset: id },
    },
  };
}

export { setPrinterProfile } from './lib/printer-profile';
