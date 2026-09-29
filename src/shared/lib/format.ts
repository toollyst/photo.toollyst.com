const TYPE_LABELS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
};

const TYPE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatImageType(type: string): string {
  return TYPE_LABELS[type] ?? type.replace('image/', '').toUpperCase();
}

export function extensionFor(type: string): string {
  return TYPE_EXTENSIONS[type] ?? 'png';
}

export function formatDimensions(width: number, height: number): string {
  return `${width}×${height}`;
}

/** Percent change from `from` to `to`, rounded. */
export function percentChange(from: number, to: number): number {
  if (from === 0) return 0;
  return Math.round(((to - from) / from) * 100);
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}
