import { OPENABLE_EXTENSIONS, OPENABLE_TYPES } from '@photo/platform';

/** An encoded image kept in memory, with object URLs ready for display. */
export type ImageAsset = {
  blob: Blob;
  url: string;
  thumbUrl: string;
  thumbBlob: Blob;
  width: number;
  height: number;
  type: string;
  size: number;
};

export const SUPPORTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  // Its first frame; saved again as PNG unless asked for GIF.
  'image/gif',
] as const;

/** iPhone photos. Opened by converting them to JPEG first. */
const HEIC_TYPES = [
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
] as const;

/** Camera RAW files LibRaw develops, by extension (systems rarely give a type). */
export const RAW_EXTENSIONS = [
  '.3fr',
  '.arw',
  '.cr2',
  '.cr3',
  '.crw',
  '.dcr',
  '.dng',
  '.erf',
  '.fff',
  '.iiq',
  '.kdc',
  '.mef',
  '.mos',
  '.mrw',
  '.nef',
  '.nrw',
  '.orf',
  '.pef',
  '.raf',
  '.raw',
  '.rw2',
  '.rwl',
  '.sr2',
  '.srf',
  '.srw',
  '.x3f',
] as const;

const RAW_TYPES = ['image/x-adobe-dng', 'image/x-raw'];

/**
 * For file inputs: every file that opens (the platform's one list, RT-164)
 * by extension and type, plus HEIC's other types (some systems give those).
 */
export const OPENABLE_IMAGE_ACCEPT = [
  ...new Set([
    ...OPENABLE_EXTENSIONS,
    ...Object.values(OPENABLE_TYPES).filter(Boolean),
    ...HEIC_TYPES,
    'audio/*',
  ]),
].join(',');

const THUMBNAIL_SIZE = 176;

export function isSupportedImage(file: Blob): boolean {
  return (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(file.type);
}

export function isHeic(file: File): boolean {
  return (
    (HEIC_TYPES as readonly string[]).includes(file.type) ||
    /\.hei[cf]$/i.test(file.name)
  );
}

/** AVIF files: the browser decodes them at 8 bits; deeper ones the engine reads (`heifToPicture`). */
export function isAvif(file: File): boolean {
  return file.type === 'image/avif' || /\.avif$/i.test(file.name);
}

export function isRaw(file: Pick<File, 'name' | 'type'>): boolean {
  const name = file.name.toLowerCase();
  return (
    RAW_TYPES.includes(file.type) ||
    RAW_EXTENSIONS.some((extension) => name.endsWith(extension))
  );
}

export function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: string,
  quality?: number,
): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('Could not encode image')),
      type,
      quality,
    );
  });
}

async function createThumbnail(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<Blob> {
  const scale = Math.min(THUMBNAIL_SIZE / width, THUMBNAIL_SIZE / height, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas, 'image/png');
}

/** Decodes a blob to read its size and build a thumbnail when none is given. */
export async function createImageAsset(
  blob: Blob,
  known?: { width: number; height: number; thumbBlob?: Blob },
): Promise<ImageAsset> {
  let { width = 0, height = 0, thumbBlob } = known ?? {};
  if (!known || !thumbBlob) {
    const bitmap = await createImageBitmap(blob);
    width = bitmap.width;
    height = bitmap.height;
    thumbBlob = await createThumbnail(bitmap, width, height);
    bitmap.close();
  }
  return {
    blob,
    url: URL.createObjectURL(blob),
    thumbUrl: URL.createObjectURL(thumbBlob),
    thumbBlob,
    width,
    height,
    type: blob.type,
    size: blob.size,
  };
}

/** How long an address stays good after what it showed left the screen. */
const LET_GO_AFTER_MS = 1000;

/**
 * Lets go of an address an `<img>` may have only just begun to read: at
 * once, it would read nothing and show broken for a moment.
 */
export function letGoOfUrl(url: string): void {
  setTimeout(() => URL.revokeObjectURL(url), LET_GO_AFTER_MS);
}

export function releaseImageAsset(asset: ImageAsset): void {
  letGoOfUrl(asset.url);
  letGoOfUrl(asset.thumbUrl);
}
