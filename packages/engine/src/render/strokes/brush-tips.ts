import {
  giveTip,
  hasTip,
  type Tip,
  tipAsset,
} from '../../core/brush/brush-tip';
import type { Stroke } from '../../core/types';

/*
 * Brush tips kept as assets (`core/brush/brush-tip.ts`): a PNG whose alpha is the
 * paint, black, so it shows as the tip does wherever pictures do. Any
 * thread reads one; the render worker has those of a layer's strokes at
 * hand before it paints them.
 */

/** A picture's alpha as a tip. */
function tipOfBitmap(picture: ImageBitmap): Tip {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('Canvas is not available.');
  context.drawImage(picture, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4 + 3];
  return { width, height, data };
}

/** The tip a file made by `tipFile` is. */
export async function readTipFile(file: Blob): Promise<Tip> {
  const picture = await createImageBitmap(file);
  try {
    return tipOfBitmap(picture);
  } finally {
    picture.close();
  }
}

/** A tip as a file of its own, for an asset. */
export async function tipFile({ width, height, data }: Tip): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const image = new ImageData(width, height);
  for (let i = 0; i < data.length; i++) image.data[i * 4 + 3] = data[i];
  context.putImageData(image, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** The assets the tips and textures of strokes are. */
export function tipAssets(strokes: readonly Stroke[]): string[] {
  const ids = new Set<string>();
  for (const { brush } of strokes) {
    const dual = brush?.dual ? brush.dualTip : undefined;
    for (const text of [brush?.tip, dual, brush?.texture]) {
      const id = tipAsset(text);
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

/** Has the tips of strokes at hand in this thread; one whose asset isn't here is painted as a round one. */
export async function tipsHere(
  strokes: readonly Stroke[],
  asset: (id: string) => Promise<ImageBitmap | null>,
) {
  for (const id of tipAssets(strokes)) {
    if (hasTip(id)) continue;
    const picture = await asset(id);
    if (picture) giveTip(id, tipOfBitmap(picture));
  }
}
