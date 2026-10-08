import type { RenderDeps } from '@photo/director-providers';
import {
  exportedFile,
  renderDocument,
  renderSteps,
  usePhotoStore,
} from '@photo/editor';

let runs = 0;

async function base64Of(blob: Blob): Promise<string> {
  return base64OfBytes(new Uint8Array(await blob.arrayBuffer()));
}

/** Bytes as base64, for an image the model reads. */
export function base64OfBytes(bytes: Uint8Array): string {
  let text = '';
  // In pieces: one call with every byte overflows the argument list.
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

const READABLE = ['image/webp', 'image/jpeg', 'image/png'] as const;

/**
 * A photo's document as a small picture for an agent to look at: rendered
 * apart from the photo (so a proposal shows without touching it), then
 * scaled down and saved as WebP by the engine's own resize and encode.
 */
export const renderForAgent: RenderDeps['render'] = async ({
  photoId,
  document,
  longestSide,
}) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  runs += 1;
  const full = await renderDocument(
    `look:${runs}`,
    photo.source.blob,
    document,
  );
  const small = await renderSteps(`look:${runs}:small`, full, [
    {
      toolId: 'resize-image',
      values: { mode: 'longest', longest: longestSide, enlarge: false },
    },
    {
      toolId: 'convert-image',
      values: { format: 'image/webp', quality: 80 },
    },
  ]);
  const type = READABLE.find((each) => each === small.type);
  if (!type) {
    throw new Error('The photo could not be saved as a picture to look at.');
  }
  const bitmap = await createImageBitmap(small);
  const { width, height } = bitmap;
  bitmap.close();
  return { data: await base64Of(small), mimeType: type, width, height };
};

/** The photo's finished file, as Download makes it, for an agent. */
export const exportForAgent: RenderDeps['exportFile'] = async (
  _context,
  photoId,
  saveFor,
  format,
) => {
  const { blob, name } = await exportedFile(photoId, saveFor, format);
  return {
    name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
  };
};
