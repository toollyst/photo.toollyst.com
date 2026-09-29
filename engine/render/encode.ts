import type { OutputSettings } from '../core/types';
import { createCanvas } from './canvas';

const ENCODABLE = ['image/jpeg', 'image/png', 'image/webp'];
const LOSSY = ['image/jpeg', 'image/webp'];
const THUMBNAIL_SIZE = 176;
const SEARCH_STEPS = 7;
const SHRINK_ATTEMPTS = 5;

const LABELS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};

export const DEFAULT_OUTPUT: OutputSettings = {
  format: 'keep',
  quality: 92,
  targetKB: 0,
  shrink: false,
  matte: '#ffffff',
};

export type Encoded = {
  blob: Blob;
  width: number;
  height: number;
  note?: string;
};

function draw(
  bitmap: ImageBitmap,
  scale: number,
  type: string,
  matte: string,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(
    bitmap.width * scale,
    bitmap.height * scale,
  );
  if (type === 'image/jpeg') {
    context.fillStyle = matte;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas: OffscreenCanvas, type: string, quality: number) =>
  canvas.convertToBlob({ type, quality: quality / 100 });

const kb = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;

/** Encodes with a fixed quality, or searches for the best quality under a target size. */
export async function encodeBitmap(
  bitmap: ImageBitmap,
  settings: OutputSettings,
  sourceType: string,
): Promise<Encoded> {
  const type =
    settings.format !== 'keep'
      ? settings.format
      : ENCODABLE.includes(sourceType)
        ? sourceType
        : 'image/png';
  const result = await encodeAs(bitmap, settings, type);
  if (result.blob.type !== type) {
    result.note = `This browser can’t save ${LABELS[type] ?? type}, so the output is ${LABELS[result.blob.type] ?? result.blob.type}.`;
  }
  return result;
}

async function encodeAs(
  bitmap: ImageBitmap,
  settings: OutputSettings,
  type: string,
): Promise<Encoded> {
  const target = settings.targetKB * 1024;
  if (!target) {
    const canvas = draw(bitmap, 1, type, settings.matte);
    return {
      blob: await toBlob(canvas, type, settings.quality),
      width: canvas.width,
      height: canvas.height,
    };
  }

  const lossy = LOSSY.includes(type);
  let scale = 1;
  let smallest: Encoded | null = null;
  for (let attempt = 0; attempt < SHRINK_ATTEMPTS; attempt++) {
    const canvas = draw(bitmap, scale, type, settings.matte);
    const at = async (quality: number): Promise<Encoded> => ({
      blob: await toBlob(canvas, type, quality),
      width: canvas.width,
      height: canvas.height,
    });

    const low = await at(lossy ? 2 : 100);
    if (low.blob.size <= target) {
      if (!lossy) return low;
      // Highest quality that still fits.
      let best = low;
      let lo = 2;
      let hi = 100;
      for (let i = 0; i < SEARCH_STEPS; i++) {
        const mid = Math.round((lo + hi) / 2);
        const candidate = await at(mid);
        if (candidate.blob.size <= target) {
          best = candidate;
          lo = mid;
        } else {
          hi = mid;
        }
        if (hi - lo <= 1) break;
      }
      return scale < 1
        ? {
            ...best,
            note: `Shrunk to ${best.width}×${best.height} to fit ${kb(target)}.`,
          }
        : best;
    }
    smallest = low;
    if (!settings.shrink) break;
    // File size grows with pixel area, so shrink both sides by the square root.
    scale *= Math.sqrt(target / low.blob.size) * 0.92;
  }
  const fallback = smallest as Encoded;
  return {
    ...fallback,
    note: `Couldn’t get under ${kb(target)}. The smallest is ${kb(fallback.blob.size)}.`,
  };
}

export async function thumbnailOf(bitmap: ImageBitmap): Promise<Blob> {
  const scale = Math.min(
    THUMBNAIL_SIZE / bitmap.width,
    THUMBNAIL_SIZE / bitmap.height,
    1,
  );
  const [canvas, context] = createCanvas(
    bitmap.width * scale,
    bitmap.height * scale,
  );
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/png' });
}
