import type { LivePaintFace, LivePaintGraph } from '../core/path/live-paint';

type XY = { x: number; y: number };

/**
 * A graph as it goes from thread to thread: the points its outlines are
 * followed by, hundreds of thousands in a large drawing, in one list of
 * numbers that is handed over and not copied one by one.
 */
export type PackedGraph = {
  /** Without those points. */
  graph: LivePaintGraph;
  /** Every point, x then y: each face's outlines in turn, then each edge's line. */
  points: Float64Array;
  /** How many points each of them has. */
  counts: Uint32Array;
};

/** The lists of points of a graph, in the order they are packed. */
const listsOf = ({ faces, edges }: LivePaintGraph): XY[][] => [
  ...faces.flatMap(({ polygons }) => polygons),
  ...edges.map(({ poly }) => poly),
];

export function pack(graph: LivePaintGraph): PackedGraph {
  const lists = listsOf(graph);
  const counts = Uint32Array.from(lists, (list) => list.length);
  const points = new Float64Array(
    2 * counts.reduce((sum, count) => sum + count, 0),
  );
  let at = 0;
  for (const list of lists) {
    for (const { x, y } of list) {
      points[at++] = x;
      points[at++] = y;
    }
  }
  return {
    graph: {
      ...graph,
      faces: graph.faces.map((face) => ({
        ...face,
        // How many there are still tells.
        polygons: face.polygons.map(() => []),
      })),
      edges: graph.edges.map((edge) => ({ ...edge, poly: [] })),
    },
    points,
    counts,
  };
}

/** The graph again; a face's points are read when it is first asked for them. */
export function unpack({ graph, points, counts }: PackedGraph): LivePaintGraph {
  let list = 0;
  let from = 0;
  /** The next list, to be read later. */
  const next = () => {
    const [start, end] = [from, from + 2 * counts[list++]];
    from = end;
    return () => {
      const read: XY[] = [];
      for (let i = start; i < end; i += 2) {
        read.push({ x: points[i], y: points[i + 1] });
      }
      return read;
    };
  };
  const later = <T extends object, K extends keyof T>(
    of: T,
    key: K,
    read: () => T[K],
  ): T => {
    let kept: T[K] | undefined;
    return Object.defineProperty(of, key, {
      enumerable: true,
      get: () => {
        kept ??= read();
        return kept;
      },
    });
  };
  return {
    ...graph,
    faces: graph.faces.map((face): LivePaintFace => {
      const reads = face.polygons.map(next);
      return later(face, 'polygons', () => reads.map((read) => read()));
    }),
    edges: graph.edges.map((edge) => later(edge, 'poly', next())),
  };
}
