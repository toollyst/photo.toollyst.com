import { rgbOfHex } from '../../core/color-space';
import {
  type GalleryEffect,
  type GallerySettings,
  galleryEffect,
} from '../../filters/gallery';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { gallery } from './spec';

export const renderGallery: LayerRenderer<typeof gallery.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    const picture = { data: Uint8ClampedArray.from(data), width, height };
    data.set(
      galleryEffect(picture, props.effect as GalleryEffect, {
        size: props.size * scale,
        detail: props.detail,
        strength: props.strength,
        angle: props.angle,
        foreground: rgbOfHex(props.ink),
        background: rgbOfHex(props.paper),
        texture: props.texture as GallerySettings['texture'],
        halftone: props.halftone as GallerySettings['halftone'],
        grain: props.grain as GallerySettings['grain'],
      }),
    );
  });
