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
  { value: 'image/avif', label: 'AVIF' },
  { value: 'image/tiff', label: 'TIFF' },
  { value: 'image/x-exr', label: 'OpenEXR' },
  { value: 'image/gif', label: 'GIF' },
] as const;

/** The RGB spaces a picture's numbers can be put in (`RGB_SPACES`). */
export const RGB_SPACE_OPTIONS = [
  { value: 'srgb', label: 'sRGB' },
  { value: 'display-p3', label: 'Display P3' },
  { value: 'adobe-rgb', label: 'Adobe RGB (1998)' },
  { value: 'prophoto-rgb', label: 'ProPhoto RGB' },
] as const;

/** Nine spots on a picture, row by row: where something sits or stays. */
export const ANCHOR_OPTIONS = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top', label: 'Top' },
  { value: 'top-right', label: 'Top right' },
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'bottom-right', label: 'Bottom right' },
] as const;

/**
 * How far along each side an anchor sits: 0 at the left or top, 0.5 in
 * the middle, 1 at the right or bottom.
 */
export function anchorShare(anchor: string): { x: number; y: number } {
  return {
    x: anchor.endsWith('left') ? 0 : anchor.endsWith('right') ? 1 : 0.5,
    y: anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? 1 : 0.5,
  };
}
