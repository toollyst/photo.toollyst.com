// The bits a sample an agent can ask a finished image file for: the output
// layer's depths but Auto, so a new depth there is one here too.

import { getLayerSpec, type SelectProp } from '@photo/engine';
import { z } from 'zod';

/** Bits a sample an image file can be asked for. */
export type FileBits = 8 | 16 | 32;

/** The output layer's depths but Auto (which the file Download saves has already). */
export const FILE_BITS = (
  getLayerSpec('encode')?.props.depth as SelectProp | undefined
)?.options.flatMap((option) =>
  typeof option.value === 'number' ? [option.value] : [],
) as [FileBits, ...FileBits[]];

/** The finished image's bits (or a Photoshop file's), as export and save_file take them. */
export const Bits = z
  .literal(FILE_BITS)
  .optional()
  .describe('Bits a sample (psd too); else TIFF when its format holds fewer.');
