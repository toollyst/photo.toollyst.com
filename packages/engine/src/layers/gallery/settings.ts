import { rgbOfHex } from '../../core/color/color-space';
import type { GallerySettings } from '../../filters/gallery';
import type { PropsOf } from '../../schema';
import type { gallery } from './spec';

/** The effect's settings from the layer's, sizes at the picture's `scale` (both engines). */
export const gallerySettings = (
  props: PropsOf<typeof gallery.props>,
  scale: number,
): GallerySettings => ({
  size: props.size * scale,
  detail: props.detail,
  strength: props.strength,
  angle: props.angle,
  foreground: rgbOfHex(props.ink),
  background: rgbOfHex(props.paper),
  texture: props.texture as GallerySettings['texture'],
  halftone: props.halftone as GallerySettings['halftone'],
  grain: props.grain as GallerySettings['grain'],
});
