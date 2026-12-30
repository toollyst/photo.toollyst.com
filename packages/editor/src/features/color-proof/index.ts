import type { ColorSettings, ColorShow } from '@photo/engine';

import { colorView } from '../../entities/photo';

/**
 * A step that shows a picture as it prints (Photoshop's Proof Colors), what
 * changes, its plates: by the document's color settings, the LUT layer over
 * the whole picture, for a view only, never kept in the document.
 */
export async function proofStep(
  color: ColorSettings | undefined,
  show: ColorShow,
) {
  // The worker makes what it shows from the settings, off this thread.
  const asset = await colorView(color, show);
  return { toolId: 'layer:lut', values: { lut: { name: 'Proof', asset } } };
}

export {
  forgetPress,
  type KeptPress,
  keptPresses,
  setKeptPress,
  setPrinterProfile,
  useKeptPresses,
} from './model/kept-presses';

export { seeThrough } from './model/see-through';
