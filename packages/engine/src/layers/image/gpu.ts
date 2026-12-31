import { applyAffine } from '../../core/place/affine';
import { placementBox } from '../../core/place/geometry';
import { isDistorted } from '../../core/place/placement';
import type { Placement, Size } from '../../core/types';
import { type Coverage, CoverCanvas } from '../../render/drawing';
import { compositePictures } from '../../render/gpu/composite';
import { clearPicture } from '../../render/gpu/paint/drawing';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture, placedPicture } from '../../render/gpu/resample';
import { placeTransform } from '../paint-ops';
import { roundedBox } from './rounded';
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

/** How large a picture `size` big is drawn in the box, before it is cut to it. */
export function fittedSize(
  placement: Placement,
  image: Size,
  size: Size,
  fit: Fit,
): Size {
  const { width, height } = placementBox(placement, image);
  if (fit === 'stretch') return { width, height };
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    width / size.width,
    height / size.height,
  );
  return { width: size.width * scale, height: size.height * scale };
}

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
  const { width, height } = fittedSize(placement, image, size, fit);
  const place = placeTransform(placement, image);
  return (s, t) =>
    applyAffine(place, -width / 2 + s * width, -height / 2 + t * height);
}

/** How much of each pixel the box, or `shown` about its middle, covers, as the canvas clips to it: its alpha. */
export function boxCover(
  placement: Placement,
  image: Size,
  shown: Size = placementBox(placement, image),
  radius = 0,
): Coverage | null {
  return new CoverCanvas(image.width, image.height).draw(
    null,
    placeTransform(placement, image),
    (context) => {
      context.fillStyle = '#000000';
      context.beginPath();
      context.roundRect(...roundedBox(shown, radius));
      context.fill();
    },
  );
}

/** `boxCover` as a picture. */
function boxCoverage(
  device: GPUDevice,
  placement: Placement,
  image: Size,
  shown: Size,
  radius: number,
): Picture {
  const drawn = boxCover(placement, image, shown, radius);
  if (!drawn) return clearPicture(device, image.width, image.height);
  return pictureOfBitmap(device, drawn.canvas);
}

export const gpuImage: GpuRenderer<typeof image.props> = (
  input,
  props,
  { device, photo },
) => {
  const picture = props.photos[0] ? photo(props.photos[0]) : null;
  if (!picture) return clearPicture(device, input.width, input.height);
  if (isDistorted(props.placement)) {
    return placedPicture(device, picture, props.placement, input);
  }
  const fit = props.fit as Fit;
  const drawn = mappedPicture(
    device,
    picture,
    fittedMap(props.placement, input, picture, fit),
    input,
    null,
    'bicubic',
  );
  if (fit !== 'cover' && !props.radius) return drawn;
  const inside = boxCoverage(
    device,
    props.placement,
    input,
    fit === 'cover'
      ? placementBox(props.placement, input)
      : fittedSize(props.placement, input, picture, fit),
    props.radius,
  );
  const out = compositePictures(device, drawn, inside, 'destination-in');
  closePicture(device, drawn);
  closePicture(device, inside);
  return out;
};
