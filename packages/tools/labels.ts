import { FORMAT_OPTIONS } from '@photo/engine';

/** "JPEG", "WebP", or "Original format" for `keep`. */
export const formatLabel = (format: unknown) =>
  format === 'keep'
    ? 'Original format'
    : (FORMAT_OPTIONS.find((option) => option.value === format)?.label ??
      String(format));

/** Today as a digicam date stamp, e.g. `'26 9 29`. */
export function todayStamp(): string {
  const now = new Date();
  const year = String(now.getFullYear()).slice(2);
  return `'${year} ${now.getMonth() + 1} ${now.getDate()}`;
}
