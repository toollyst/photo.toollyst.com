import { fillMeshFloats, meshTriangles } from '../../core/paint/gradient-mesh';
import { placementBox } from '../../core/place/geometry';
import { createCanvas } from '../../render/canvas';
import { keepInsidePicture } from '../../render/gpu/mask';
import { meshFillPicture } from '../../render/gpu/paint/mesh-fill';
import {
  closePicture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { placedPicture } from '../../render/gpu/resample';
import { meshEdge } from './edge';
import type { gradientMesh } from './spec';

/*
 * Worker only. A gradient mesh on the GPU (`render.ts`): its triangles
 * filled in floats, unrounded, into a picture its box's size, on the GPU
 * (`meshFillPicture`; on the CPU, `fillMeshFloats`, for a mesh it can't
 * take); kept inside its edge as the canvas covers it (the same path, its
 * coverage in 8 bits); then placed in its box as a picture is
 * (`placedPicture`). An overlay.
 */

export const gpuGradientMesh: GpuRenderer<typeof gradientMesh.props> = (
  input,
  props,
  { device },
) => {
  const box = placementBox(props.placement, input);
  const width = Math.max(1, Math.round(box.width));
  const height = Math.max(1, Math.round(box.height));
  const triangles = meshTriangles(props.mesh, width, height);
  const filled =
    meshFillPicture(device, triangles, width, height) ??
    pictureOfFloats(
      device,
      width,
      height,
      fillMeshFloats(triangles, width, height),
    );
  const [canvas, context] = createCanvas(width, height);
  context.fillStyle = '#ffffff';
  context.fill(meshEdge(triangles), 'nonzero');
  const edge = pictureOfBitmap(device, canvas);
  const clipped = keepInsidePicture(device, filled, edge);
  closePicture(device, filled);
  closePicture(device, edge);
  const placed = placedPicture(device, clipped, props.placement, input);
  closePicture(device, clipped);
  return placed;
};
