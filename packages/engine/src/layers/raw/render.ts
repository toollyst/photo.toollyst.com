import {
  developRaw,
  type RawPixels,
  unpackRawPixels,
} from '../../core/color/raw-develop';
import { assetBytes } from '../../render/assets';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { raw } from './spec';

/*
 * Worker only. The picture developed again from the RAW's linear pixels,
 * the input's size (smaller in a preview). The last pixels read are kept,
 * so a slider moved reads the file once.
 */

let kept: { id: string; pixels: RawPixels } | null = null;

async function pixelsOf(id: string): Promise<RawPixels | null> {
  if (kept?.id === id) return kept.pixels;
  const bytes = await assetBytes(id);
  const pixels = bytes ? unpackRawPixels(bytes) : null;
  if (pixels) kept = { id, pixels };
  return pixels;
}

export const renderRaw: LayerRenderer<typeof raw.props> = async (
  input,
  props,
  context,
) => {
  // Never the 8-bit picture passed on as if it were developed.
  if (!props.linear) {
    throw new Error(
      'This Camera RAW layer has no camera data: it develops only a photo opened from a RAW file.',
    );
  }
  const pixels = await pixelsOf(props.linear);
  if (!pixels) throw new Error('This RAW’s camera data is missing.');
  context.status('Developing the RAW…');
  const bytes = developRaw(pixels, props, input);
  const [output, canvas] = createCanvas(input.width, input.height);
  canvas.putImageData(new ImageData(bytes, input.width, input.height), 0, 0);
  return output;
};
