import {
  combinePaths,
  type Outline,
  type Paper,
  type PathData,
  type PathOp,
  type PathPoint,
  type Size,
} from '@photo/engine';

import type { PsdFile, PsdLayer, PsdVectorMask } from './psd';

/*
 * A Photoshop vector mask (a shape layer's shape, or a mask) is built of
 * components, each put to the ones before it: added, taken away, what both
 * cover, or what only one does; a subpath that names nothing is part of the
 * component before it. Here one path is one outline, so the components are
 * worked out into one (paper.js, which the window loads and hands in) as
 * the file comes in. Pure.
 */

type PsdPath = PsdVectorMask['paths'][number];

const OPS: Record<string, PathOp> = {
  combine: 'unite',
  subtract: 'subtract',
  intersect: 'intersect',
  exclude: 'exclude',
};

/** The mask's subpaths by component. */
function componentsOf(paths: readonly PsdPath[]): PsdPath[][] {
  const components: PsdPath[][] = [];
  for (const path of paths) {
    const last = components.at(-1);
    if (last && !path.operation) last.push(path);
    else components.push([path]);
  }
  return components;
}

/** Subpaths in pixels of the file, or in shares of `file`; a knot without a handle has none (null). */
export const pathOfPsd = (
  paths: readonly PsdPath[],
  file: Size = { width: 1, height: 1 },
): PathData =>
  paths.flatMap(({ open, knots }) => {
    const at = (x: number, y: number) => ({
      x: x / file.width,
      y: y / file.height,
    });
    const points = knots.flatMap(({ points: p }): PathPoint[] => {
      if (p.length < 6) return [];
      const corner = (x: number, y: number) =>
        x === p[2] && y === p[3] ? null : at(x, y);
      return [
        {
          ...at(p[2], p[3]),
          in: corner(p[0], p[1]),
          out: corner(p[4], p[5]),
        },
      ];
    });
    return points.length < 2 ? [] : [{ closed: !open, points }];
  });

export const fillRuleOfPsd = (paths: readonly PsdPath[]) =>
  paths[0]?.fillRule === 'non-zero' ? 'nonzero' : 'evenodd';

/** One outline as the file says one; `operation`: what the first of it was. */
const toPsd = (path: PathData, operation = 'combine'): PsdPath[] =>
  path.map(({ closed, points }, k) => ({
    open: !closed,
    ...(k ? {} : { operation: operation as PsdPath['operation'] }),
    fillRule: 'even-odd',
    knots: points.map((point) => {
      const into = point.in ?? point;
      const out = point.out ?? point;
      return {
        linked: false,
        points: [into.x, into.y, point.x, point.y, out.x, out.y],
      };
    }),
  }));

/** Whether a layer's vector mask is more than one outline as we draw it. */
function isBuilt(layer: PsdLayer): boolean {
  const mask = layer.vectorMask;
  if (!mask?.paths.length || mask.disable) return false;
  const components = componentsOf(mask.paths);
  // A line with open ends is no area to add to another.
  if (
    layer.vectorStroke?.strokeEnabled &&
    mask.paths.some((path) => path.open) &&
    components.every(
      ([{ operation }]) => (operation ?? 'combine') === 'combine',
    )
  ) {
    return false;
  }
  return (
    components.length > 1 ||
    components[0][0].operation === 'subtract' ||
    // A shape takes its fill rule, a mask has none; a shape is not inverted.
    (layer.vectorFill ? !!mask.invert : mask.paths.length > 1)
  );
}

function* everyLayer(layers: readonly PsdLayer[] = []): Generator<PsdLayer> {
  for (const layer of layers) {
    yield layer;
    yield* everyLayer(layer.children);
  }
}

/** Whether a file has vector masks `withPlainPaths` has to work out. */
export const hasBuiltPaths = (psd: PsdFile): boolean =>
  [...everyLayer(psd.children)].some(isBuilt);

/** The file with every vector mask one outline, which fills the same by either rule. */
export function withPlainPaths(psd: PsdFile, paper: Paper): PsdFile {
  const plain = (layer: PsdLayer): PsdLayer => {
    const children = layer.children?.map(plain);
    const own = children ? { ...layer, children } : layer;
    return isBuilt(layer) ? worked(own, psd, paper) : own;
  };
  return { ...psd, children: psd.children?.map(plain) };
}

function worked(layer: PsdLayer, file: Size, paper: Paper): PsdLayer {
  const mask = layer.vectorMask as PsdVectorMask;
  // All there is, past the edges by the outline's width: none is drawn along them.
  const past = 1 + (layer.vectorStroke?.lineWidth?.value ?? 0);
  const all: Outline = {
    path: [
      {
        closed: true,
        points: [
          { x: -past, y: -past },
          { x: file.width + past, y: -past },
          { x: file.width + past, y: file.height + past },
          { x: -past, y: file.height + past },
        ],
      },
    ],
    fillRule: 'nonzero',
  };
  let made: PathData = [];
  for (const [k, component] of componentsOf(mask.paths).entries()) {
    const op = OPS[component[0].operation ?? 'combine'];
    const next: Outline = {
      path: pathOfPsd(component),
      fillRule: fillRuleOfPsd(component),
    };
    // The first is put to nothing, and taken away from all there is.
    if (k === 0) {
      made = combinePaths(
        paper,
        op === 'subtract' ? 'subtract' : 'unite',
        op === 'subtract' ? [all, next] : [next, { ...next, path: [] }],
      );
    } else {
      made = combinePaths(paper, op, [
        { path: made, fillRule: 'evenodd' },
        next,
      ]);
    }
  }
  const isShape = !!layer.vectorFill;
  const inside = isShape && mask.invert;
  if (inside) {
    made = combinePaths(paper, 'subtract', [
      all,
      { path: made, fillRule: 'evenodd' },
    ]);
  }
  if (!made.length) {
    // Nothing is left: a shape draws nothing, a mask hides everything.
    if (isShape) return { ...layer, vectorFill: undefined };
    return {
      ...layer,
      vectorMask: { ...mask, paths: toPsd(all.path), invert: !mask.invert },
    };
  }
  return {
    ...layer,
    vectorMask: {
      ...mask,
      paths: toPsd(made, mask.paths[0].operation),
      ...(inside ? { invert: false } : {}),
    },
  };
}
