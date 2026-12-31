import type { PathData } from '../../src/core/path/vector-path';

/** Whether a place of a picture is inside a path 0–1 of it: by how often its loops, straight from point to point, cross the way there. */
export const fromPathData =
  (path: PathData, width: number, height: number) => (x: number, y: number) => {
    let inside = false;
    for (const { points } of path)
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        const [ay, by] = [a.y * height, b.y * height];
        if (ay > y === by > y) return;
        const cross =
          a.x * width + ((y - ay) / (by - ay)) * (b.x - a.x) * width;
        if (cross > x) inside = !inside;
      });
    return inside;
  };
