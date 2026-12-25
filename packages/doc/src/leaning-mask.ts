import {
  type Affine,
  type Area,
  areaMatrixPixels,
  areaMatrixShares,
  invertAffine,
  multiplyAffine,
  type Placement,
  placementAffine,
  placementFromAffine,
  type Rect,
  type Size,
} from '@photo/engine';

/*
 * A rectangle or an ellipse a layer is masked with, once the photo under it
 * is straightened: it leans with the photo (`reframe.ts` keeps what it was
 * and how it moved since), so it is a turned box to move and size, not a
 * frame along the picture's sides.
 */

/** A leaning mask's shape, and the box it fills. */
export type LeaningMask = { shape: 'rect' | 'ellipse'; placement: Placement };

/** The one box or ellipse a layer's own mask was, and how it moved since; null for any other area. */
function ownBox(area: Area | null | undefined) {
  const [part, ...more] = area?.parts ?? [];
  if (more.length || part?.shape.kind !== 'moved' || !part.shape.own) {
    return null;
  }
  const { matrix } = part.shape;
  const shape = part.shape.area.parts[0]?.shape;
  return shape?.kind === 'rect' || shape?.kind === 'ellipse'
    ? { kind: shape.kind, rect: shape.rect, matrix }
    : null;
}

/** 0–1 of a box, in a picture's pixels. */
const boxPixels = (rect: Rect, { width, height }: Size): Affine => [
  rect.width * width,
  0,
  0,
  rect.height * height,
  rect.x * width,
  rect.y * height,
];

const PLAIN: Placement = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

/** What a layer's area mask is as a turned box on a picture `frame` big, when it is one. */
export function leaningMask(
  area: Area | null | undefined,
  frame: Size,
): LeaningMask | null {
  const own = ownBox(area);
  const placement =
    own &&
    placementFromAffine(
      multiplyAffine(
        areaMatrixPixels(own.matrix, frame),
        boxPixels(own.rect, frame),
      ),
      frame,
      PLAIN,
    );
  return own && placement ? { shape: own.kind, placement } : null;
}

/** Angles a hand didn't turn come back as they went but for how a box is kept. */
const SAME_ANGLE = 0.01;

/**
 * The mask with its box put at `to`. Only moved or sized, it leans by the
 * very angle it did, so it is level when the photo is.
 */
export function placeLeaningMask(
  area: Area,
  to: Placement,
  frame: Size,
): Area | null {
  const own = ownBox(area);
  const was = leaningMask(area, frame);
  const back = own && invertAffine(boxPixels(own.rect, frame));
  if (!was || !back) return null;
  const { placement } = was;
  const as = (key: 'rotation' | 'skewX' | 'skewY') =>
    Math.abs((to[key] ?? 0) - (placement[key] ?? 0)) < SAME_ANGLE
      ? placement[key]
      : to[key];
  const next = placementAffine(
    {
      ...to,
      rotation: as('rotation') ?? 0,
      skewX: as('skewX'),
      skewY: as('skewY'),
    },
    frame,
  );
  const matrix = areaMatrixShares(multiplyAffine(next, back), frame);
  return withMatrix(area, matrix);
}

/** The mask moved by a map of 0–1 of the picture, as its layer was (`linked-mask.ts`); null for one that isn't a box of its own. */
export function moveLeaningMask(area: Area, by: Affine): Area | null {
  const own = ownBox(area);
  return own ? withMatrix(area, multiplyAffine(by, own.matrix)) : null;
}

const withMatrix = (area: Area, matrix: Affine): Area => ({
  ...area,
  parts: area.parts.map((part) =>
    part.shape.kind === 'moved'
      ? { ...part, shape: { ...part.shape, matrix } }
      : part,
  ),
});
