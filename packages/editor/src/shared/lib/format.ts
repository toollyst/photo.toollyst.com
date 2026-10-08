const TYPE_LABELS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
  'application/pdf': 'PDF',
  'image/svg+xml': 'SVG',
};

const TYPE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'application/pdf': 'pdf',
  'image/svg+xml': 'svg',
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

/** Shortens long names in the middle so the extension stays visible: "IMG_2026…final.jpg". */
export function shortenMiddle(text: string, max = 40): string {
  if (text.length <= max) return text;
  const keep = max - 1;
  const head = Math.ceil(keep * 0.6);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}
