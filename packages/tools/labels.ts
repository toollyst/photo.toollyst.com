import { FORMAT_OPTIONS } from '@photo/engine';

/** "JPEG", "WebP", or "Original format" for `keep`. */
export const formatLabel = (format: unknown) =>
  format === 'keep'
    ? 'Original format'
    : (FORMAT_OPTIONS.find((option) => option.value === format)?.label ??
      String(format));
