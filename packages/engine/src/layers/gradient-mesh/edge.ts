import type { MeshTriangles } from '../../core/paint/gradient-mesh';

/** Worker only. The mesh's outline as a path, what its fill is clipped smooth by (both engines). */
export function meshEdge(triangles: MeshTriangles): Path2D {
  const edge = new Path2D();
  triangles.outline.forEach((vertex, k) => {
    const x = triangles.positions[vertex * 2];
    const y = triangles.positions[vertex * 2 + 1];
    if (k) edge.lineTo(x, y);
    else edge.moveTo(x, y);
  });
  edge.closePath();
  return edge;
}
