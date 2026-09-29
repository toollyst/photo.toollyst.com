/** Aspect ratios offered wherever a ratio is picked. Values parse with `parseAspect`. */
export const ASPECT_OPTIONS = [
  { value: 'free', label: 'Free' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
  { value: '3:4', label: '3:4' },
  { value: '2:3', label: '2:3' },
  { value: '9:16', label: '9:16' },
  { value: '5:4', label: '5:4' },
  { value: '4:3', label: '4:3' },
  { value: '3:2', label: '3:2' },
  { value: '16:9', label: '16:9' },
  { value: '1.91:1', label: '1.91:1' },
  { value: '3:1', label: '3:1' },
] as const;

export const FIXED_ASPECT_OPTIONS = ASPECT_OPTIONS.filter(
  (option) => option.value !== 'free',
);

export const FORMAT_OPTIONS = [
  { value: 'keep', label: 'Same as original' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/png', label: 'PNG' },
  { value: 'image/webp', label: 'WebP' },
] as const;
