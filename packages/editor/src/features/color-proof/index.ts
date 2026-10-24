import { type ColorSettings, colorViewAsset } from '@photo/engine';

import { addAsset, assetBlob } from '../../entities/photo';

/**
 * A step that shows a picture as it prints (Photoshop's Proof Colors) or
 * with what will not print in gray (Gamut Warning), by the document's color
 * settings: the LUT layer over the whole picture, for a view only, never
 * kept in the document.
 */
export function proofStep(
  color: ColorSettings | undefined,
  show: 'colors' | 'gamut',
) {
  // The view is an asset named by the settings: the same settings make the
  // same one, kept once (and the GPU's work from it with it). The worker
  // makes what it shows from them, off this thread.
  const { id, blob } = colorViewAsset(color, show);
  if (!assetBlob(id)) addAsset(blob, id);
  return {
    toolId: 'layer:lut',
    values: {
      lut: { name: show === 'gamut' ? 'Gamut warning' : 'Proof', asset: id },
    },
  };
}

export { setPrinterProfile } from './lib/printer-profile';
