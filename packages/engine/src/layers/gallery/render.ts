import { type GalleryEffect, galleryEffect } from '../../filters/gallery';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { gallerySettings } from './settings';
import type { gallery } from './spec';

export const renderGallery: LayerRenderer<typeof gallery.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    const picture = { data: Uint8ClampedArray.from(data), width, height };
    data.set(
      galleryEffect(
        picture,
        props.effect as GalleryEffect,
        gallerySettings(props, scale),
      ),
    );
  });
