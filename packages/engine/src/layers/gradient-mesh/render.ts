import { placementBox } from '../../core/geometry';
import { fillMeshTriangles, meshTriangles } from '../../core/gradient-mesh';
import { createCanvas } from '../../render/canvas';
import { drawPlaced } from '../../render/placed';
import type { LayerRenderer } from '../define';
import type { gradientMesh } from './spec';

/*
 * Worker only. The mesh filled into a picture its box's size (pure
 * triangles), clipped smooth by its edge, then placed in its box as a
 * picture is: turned, flipped, skewed, in perspective or warped.
 */

export const renderGradientMesh: LayerRenderer<typeof gradientMesh.props> = (
  input,
  props,
) => {
  const box = placementBox(props.placement, input);
  const width = Math.max(1, Math.round(box.width));
  const height = Math.max(1, Math.round(box.height));
  const triangles = meshTriangles(props.mesh, width, height);
  const [filled, filledContext] = createCanvas(width, height);
  filledContext.putImageData(
    new ImageData(fillMeshTriangles(triangles, width, height), width, height),
    0,
    0,
  );
  const [clipped, context] = createCanvas(width, height);
  const edge = new Path2D();
  triangles.outline.forEach((vertex, k) => {
    const x = triangles.positions[vertex * 2];
    const y = triangles.positions[vertex * 2 + 1];
    if (k) edge.lineTo(x, y);
    else edge.moveTo(x, y);
  });
  edge.closePath();
  context.clip(edge, 'nonzero');
  context.drawImage(filled, 0, 0);
  return drawPlaced(clipped, props.placement, input);
};
