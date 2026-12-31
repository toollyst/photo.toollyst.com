import { applyAffine } from '../../core/place/affine';
import { placementBox } from '../../core/place/geometry';
import { isDistorted } from '../../core/place/placement';
import type { Placement, Size } from '../../core/types';
import { type Coverage, CoverCanvas } from '../../render/drawing';
import { compositePictures } from '../../render/gpu/composite';
import { pictureOfPhoto } from '../../render/gpu/other-photo';
import { clearPicture } from '../../render/gpu/paint/drawing';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture, placedPicture } from '../../render/gpu/resample';
import { placeTransform } from '../paint-ops';
import type { image } from './spec';

/*
 * Worker only. Another open photo placed on this one, on the GPU
 * (`render.ts`): bent by its box's corners or warp as a picture is
 * (`placedPicture`); else fitted in its box (whole, filling it, or
 * stretched), turned and slanted with it, read bicubically where it is
 * enlarged and from its halves where shrunk, in floats; filling the box,
 * cut to it as the canvas clips it. An overlay.
 */

type Fit = 'contain' | 'cover' | 'stretch';

/**
 * Where a picture `size` big lands in the box (`fit`), as 0–1 of it to
 * pixels of `image`: centered, scaled to fit within it or to fill it, or
 * stretched to it (`render.ts`).
 */
export function fittedMap(
  placement: Placement,
  image: Size,
  size: Size,
  fit: Fit,
): (s: number, t: number) => [number, number] {
  const box = placementBox(placement, image);
  let width = box.width;
  let height = box.height;
  if (fit !== 'stretch') {
    const scale = (fit === 'cover' ? Math.max : Math.min)(
      box.width / size.width,
      box.height / size.height,
    );
    width = size.width * scale;
    height = size.height * scale;
  }
  const place = placeTransform(placement, image);
  return (s, t) =>
    applyAffine(place, -width / 2 + s * width, -height / 2 + t * height);
}

/** How much of each pixel the box covers, as the canvas clips to it: its alpha. */
export function boxCover(placement: Placement, image: Size): Coverage | null {
  const box = placementBox(placement, image);
  return new CoverCanvas(image.width, image.height).draw(
    null,
    placeTransform(placement, image),
    (context) => {
      context.fillStyle = '#000000';
      context.fillRect(-box.width / 2, -box.height / 2, box.width, box.height);
    },
  );
}

/** `boxCover` as a picture. */
function boxCoverage(
  device: GPUDevice,
  placement: Placement,
  image: Size,
): Picture {
  const drawn = boxCover(placement, image);
  if (!drawn) return clearPicture(device, image.width, image.height);
  return pictureOfBitmap(device, drawn.canvas);
}

export const gpuImage: GpuRenderer<typeof image.props> = async (
  input,
  props,
  { device, photo },
) => {
  const picture = await pictureOfPhoto(photo, props.photos[0]);
  if (!picture) return clearPicture(device, input.width, input.height);
  if (isDistorted(props.placement)) {
    return placedPicture(device, picture, props.placement, input);
  }
  const drawn = mappedPicture(
    device,
    picture,
    fittedMap(props.placement, input, picture, props.fit as Fit),
    input,
    null,
    'bicubic',
  );
  if (props.fit !== 'cover') return drawn;
  const inside = boxCoverage(device, props.placement, input);
  const out = compositePictures(device, drawn, inside, 'destination-in');
  closePicture(device, drawn);
  closePicture(device, inside);
  return out;
};
