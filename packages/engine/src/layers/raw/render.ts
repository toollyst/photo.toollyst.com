import {
  developRaw,
  type RawDevelop,
  type RawPixels,
  rawGain,
  unpackRawPixels,
} from '../../core/color/raw-develop';
import { assetBytes } from '../../render/assets';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { raw } from './spec';

/*
 * Worker only. The picture developed again from the RAW's linear pixels,
 * the input's size (smaller in a preview). The last pixels read are kept
 * with their automatic gain, so a slider moved reads the file, and counts
 * all its pixels, once.
 */

type Kept = { id: string; pixels: RawPixels; gain?: number };

let kept: Kept | null = null;

async function readOf(id: string): Promise<Kept | null> {
  if (kept?.id === id) return kept;
  const bytes = await assetBytes(id);
  const pixels = bytes ? unpackRawPixels(bytes) : null;
  if (pixels) kept = { id, pixels };
  return pixels && kept;
}

/** The settings with the RAW's automatic gain, counted once, as stops of the exposure. */
function withGain(read: Kept, settings: RawDevelop): RawDevelop {
  if (settings.auto === false) return settings;
  read.gain ??= rawGain(read.pixels);
  return {
    ...settings,
    auto: false,
    exposure: (settings.exposure ?? 0) + Math.log2(read.gain),
  };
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
  const read = await readOf(props.linear);
  if (!read) throw new Error('This RAW’s camera data is missing.');
  context.status('Developing the RAW…');
  const bytes = developRaw(read.pixels, withGain(read, props), input);
  const [output, canvas] = createCanvas(input.width, input.height);
  canvas.putImageData(new ImageData(bytes, input.width, input.height), 0, 0);
  return output;
};
