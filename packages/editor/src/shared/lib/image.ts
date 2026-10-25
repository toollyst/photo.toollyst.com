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

/** For file inputs: every type that opens, plus HEIC by extension (some systems give no type). */
export const OPENABLE_IMAGE_ACCEPT = [
  ...SUPPORTED_IMAGE_TYPES,
  ...HEIC_TYPES,
  '.heic',
  '.heif',
  // TIFF and OpenEXR, read by the engine at their own depth.
  'image/tiff',
  '.tif',
  '.tiff',
  'image/x-exr',
  '.exr',
  // Camera RAW, developed by LibRaw.
  ...RAW_TYPES,
  ...RAW_EXTENSIONS,
  // Drawings, Photoshop and Illustrator files, opened as layers.
  'image/svg+xml',
  '.svg',
  'image/vnd.adobe.photoshop',
  '.psd',
  '.psb',
  'application/pdf',
  '.pdf',
  // Illustrator files saved PDF compatible.
  'application/illustrator',
  '.ai',
  // Videos, a clip on a layer.
  'video/mp4',
  'video/quicktime',
  'video/webm',
  '.mp4',
  '.m4v',
  '.mov',
  '.webm',
  // Sounds go on the video timeline.
  'audio/*',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  // Font files, for the text of the photo shown.
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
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

export function isRaw(file: File): boolean {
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

export function releaseImageAsset(asset: ImageAsset): void {
  URL.revokeObjectURL(asset.url);
  URL.revokeObjectURL(asset.thumbUrl);
}
