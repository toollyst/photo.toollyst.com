import {
  DEFAULT_OUTPUT,
  type FormValues,
  mostBitsOf,
  outputTypeOf,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { zoneSpans } from '../read';

const ENCODE_TOOL = 'layer:encode';

/*
 * The finished picture as image files at a bit depth, as an agent’s
 * export asks for it (`bits`): the photo's canvas and layers as they are,
 * then its own file at those bits, in its format when that holds them,
 * else TIFF (8, 16 and 32 bits). The other export settings stay (its
 * artboards or a split still cut it in files of those bits). Pure.
 */

/**
 * The document to render for the photo's image at `bits` a sample. `own`
 * is the file its last output layer that is on chose (null: none, saved
 * as its source); `sourceType` the type of the file it came from (for
 * Same as original); `resize` an export size's values, run on the canvas
 * before the layers as slices do (not for pieces: their boxes are the
 * canvas's pixels).
 */
export function bitsRender(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  bits: 8 | 16 | 32,
  {
    own,
    sourceType,
    resize,
  }: { own: FormValues | null; sourceType: string; resize?: FormValues },
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const spans = zoneSpans(photo);
  const chosen: FormValues = own ?? { ...DEFAULT_OUTPUT };
  const type = outputTypeOf(String(chosen.format ?? 'keep'), sourceType);
  // A palette PNG holds 8 bits; asked for more, a full-color one.
  const png8 = bits === 8 && chosen.png8 === true;
  const format = mostBitsOf(type, png8) >= bits ? type : 'image/tiff';
  const values: FormValues =
    format === type && bits === 8
      ? { ...chosen, depth: 8 }
      : // A file of its own kind now: lossless, so no size limit to reach.
        { ...chosen, format, png8, mode: 'quality', depth: bits };
  const sized: Step[] = resize
    ? [
        {
          id: 'bits:size',
          enabled: true,
          toolId: 'layer:resize',
          values: resize,
        },
      ]
    : [];
  return {
    steps: [
      ...photo.steps.slice(0, spans.canvas[1]),
      ...sized,
      ...photo.steps.slice(...spans.layer),
      ...photo.steps
        .slice(spans.export[0])
        .filter((step) => step.toolId !== ENCODE_TOOL),
      { id: 'bits:file', enabled: true, toolId: ENCODE_TOOL, values },
    ],
    groups: photo.groups,
  };
}
