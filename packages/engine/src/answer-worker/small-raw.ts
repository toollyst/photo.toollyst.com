import { packSmallRaw, unpackSmallRaw } from '../codecs/small-raw';
import { packRawPixels, unpackRawPixels } from '../core/color/raw-develop';

/* Worker only: a RAW's camera data made small, and large again (`questions.ts`). */

const TYPE = { type: 'application/octet-stream' };

export async function madeSmall({
  linear,
  side,
}: {
  linear: Blob;
  side: number;
}): Promise<Blob> {
  const raw = unpackRawPixels(await linear.arrayBuffer());
  if (!raw) throw new Error('This is no camera data.');
  return new Blob([await packSmallRaw(raw, side)], TYPE);
}

export async function madeLarge(file: Blob): Promise<Blob> {
  const raw = await unpackSmallRaw(new Uint8Array(await file.arrayBuffer()));
  return new Blob([packRawPixels(raw)], TYPE);
}
