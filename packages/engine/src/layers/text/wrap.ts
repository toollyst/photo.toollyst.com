import { type Polyline, polylineOf } from '../../core/path/path-walk';
import type { PathData } from '../../core/path/vector-path';
import { pictureMap } from '../../core/place/placement';
import type { Placement, Size } from '../../core/types';
import { normalizeProps, type WrapObject } from '../../schema';
import { type LayerSpec, layerSchema } from '../define';
import type { FlowFrame } from './flow';

/*
 * Illustrator's Text Wrap: the layers above area type that have it on push
 * its lines aside. Each is its outline (a shape's or a path's own, else its
 * box) on the picture, and how far off the text keeps; in a frame's own
 * units, it takes away the parts of each line it reaches.
 */

/**
 * How a layer's kind is found: the layers' index hands it over once every
 * kind is defined (it holds this file's text layer, so it can't be read
 * from here).
 */
let specOf: (kind: string) => LayerSpec | undefined = () => undefined;

export function findLayerSpecsWith(find: typeof specOf) {
  specOf = find;
}

/** A layer text wraps around, on the picture: its outlines in pixels, how far off it keeps (pixels) and whether the text goes inside. */
export type WrapShape = { lines: Polyline[]; offset: number; invert: boolean };

const SQUARE: PathData = [
  {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  },
];

/** The layers in `wraps` as outlines on `image`; those with no box left out. */
export function wrapShapes(
  wraps: readonly WrapObject[],
  image: Size,
): WrapShape[] {
  const short = Math.min(image.width, image.height);
  return wraps.flatMap((wrap): WrapShape[] => {
    const spec = specOf(wrap.kind);
    if (!spec) return [];
    const props = normalizeProps(layerSchema(spec), wrap.props);
    const placement = props.placement as Placement | undefined;
    if (!placement || !(placement.width > 0) || !(placement.height > 0)) {
      return [];
    }
    const box = {
      width: placement.width * image.width,
      height: placement.height * image.height,
    };
    const path = spec.outline ? spec.outline(props, box).path : SQUARE;
    const map = pictureMap(placement, image);
    const lines = path.flatMap((subpath) => {
      const line = polylineOf({ ...subpath, closed: true }, (point) => {
        const [x, y] = map(point.x, point.y);
        return { x, y };
      });
      return line ? [line] : [];
    });
    return lines.length
      ? [{ lines, offset: (short * wrap.offset) / 100, invert: wrap.invert }]
      : [];
  });
}

/** `shapes` in a frame's own units (its middle at 0, 0, unturned). */
export function inFrame(shapes: readonly WrapShape[], frame: FlowFrame) {
  const cos = Math.cos(frame.angle);
  const sin = Math.sin(frame.angle);
  return shapes.map((shape) => ({
    ...shape,
    lines: shape.lines.map(({ xs, ys, ...rest }) => {
      const nx: number[] = [];
      const ny: number[] = [];
      for (let i = 0; i < xs.length; i++) {
        const dx = xs[i] - frame.cx;
        const dy = ys[i] - frame.cy;
        nx.push(dx * cos + dy * sin);
        ny.push(-dx * sin + dy * cos);
      }
      return { ...rest, xs: nx, ys: ny };
    }),
  }));
}
