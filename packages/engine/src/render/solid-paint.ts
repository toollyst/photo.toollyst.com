import type { SolidArt } from '../core/solid/draw';
import type { ArtSurface, SolidMesh } from '../core/solid/mesh';
import { meshOfSolid, putSolid, seeSolid } from '../core/solid/picture';
import { artMarks } from '../layers/brushes';
import { paintMarks } from '../layers/paint';
import type { LaidArt, SolidPainting } from '../layers/vector';
import { createCanvas } from './canvas';
import { pictureLevels } from './distort';

/*
 * Worker only. A 3D object on the canvas (`SolidPainting`): made once for
 * its shape (turning it or its light makes nothing anew), then drawn and
 * lit a band of rows at a time, the artwork on it read as a picture so it
 * bends, hides and is lit as the surface is.
 */

type Ctx = OffscreenCanvasRenderingContext2D;

/** The last few objects made, newest last. */
const made = new Map<string, SolidMesh>();
const KEPT = 6;

/** The object of an outline, made or kept: which way it is turned and lit is not in it. */
function meshOf(painting: SolidPainting): SolidMesh {
  const { path, box, settings } = painting;
  const {
    rotateX: _x,
    rotateY: _y,
    rotateZ: _z,
    perspective: _eye,
    lightAngle: _angle,
    lightHeight: _height,
    intensity: _intensity,
    ambient: _ambient,
    highlight: _highlight,
    ...shape
  } = settings;
  const key = JSON.stringify([path, box, shape]);
  const kept = made.get(key);
  const mesh = kept ?? meshOfSolid(painting);
  made.delete(key);
  made.set(key, mesh);
  for (const oldest of made.keys()) {
    if (made.size <= KEPT) break;
    made.delete(oldest);
  }
  return mesh;
}

/** The longest side artwork is read at, in pixels. */
const ART_SIDE = 8192;

/** A picture's pixels as read for a size, kept while the picture is. */
const read = new WeakMap<
  object,
  { side: number; levels: SolidArt['levels'] }
>();

/**
 * The artwork laid on the object, as pixels: an outline's drawn at the
 * size it lands (`grown` how much larger than flat, at most), a picture's
 * own, made smaller first where it lands much smaller.
 */
function artOf(
  art: LaidArt | null,
  on: ArtSurface | null | undefined,
  grown: number,
): SolidArt | null {
  if (!art || !on) return null;
  const { bounds, marks, picture } = art.art;
  const width = (bounds.width || 1) * art.share;
  const height = (bounds.height || 1) * art.share;
  const place = {
    left: art.x - width / 2,
    top: art.y - height / 2,
    width,
    height,
    round: on.round ? on.width : 0,
  };
  const across = Math.max(1, Math.round(width * grown));
  const down = Math.max(1, Math.round(height * grown));
  const fit = Math.min(1, ART_SIDE / Math.max(across, down));
  if (marks) {
    const w = Math.max(1, Math.round(across * fit));
    const h = Math.max(1, Math.round(down * fit));
    const [canvas, context] = createCanvas(w, h);
    paintMarks(
      context,
      artMarks(
        art.art,
        (u, v) => ({ x: u * w, y: (v + 0.5) * h }),
        true,
        w / (bounds.width || 1),
        (color) => color,
      ),
    );
    return { ...place, levels: pictureLevels(canvas) };
  }
  if (!picture) return null;
  // Read at twice its landing at most, and kept: turning the object reads it again.
  const longest = Math.max(picture.width, picture.height);
  const side = Math.min(longest, Math.max(across, down) * fit * 2, ART_SIDE);
  let kept = read.get(picture);
  if (!kept || kept.side < side * 0.99 || kept.side > side * 2.5) {
    const by = side / longest;
    kept = {
      side,
      levels: pictureLevels(
        picture,
        Math.max(1, Math.round(picture.width * by)),
        Math.max(1, Math.round(picture.height * by)),
      ),
    };
    read.set(picture, kept);
  }
  return { ...place, levels: kept.levels };
}

/** A 3D object on the canvas, in its mark's place (`ctx`'s transform). */
export function paintSolid(ctx: Ctx, painting: SolidPainting) {
  const mesh = meshOf(painting);
  const { a, b, c, d, e, f } = ctx.getTransform();
  const seen = seeSolid(painting, mesh, { a, b, c, d, e, f });
  if (!seen.box) return;
  // How much nearer the nearest part is than the middle, so larger.
  let nearest = 1;
  for (const by of seen.corners.weight) if (by > nearest) nearest = by;
  for (const { frame } of seen.flats) {
    for (const by of frame.weight) if (by > nearest) nearest = by;
  }
  const grown = Math.max(Math.hypot(a, b), Math.hypot(c, d)) * nearest;
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  putSolid(
    painting,
    seen,
    { width, height },
    [
      artOf(painting.front, mesh.surfaces[0], grown),
      artOf(painting.side, mesh.surfaces[1], grown),
    ],
    (part) => {
      const [canvas, to] = createCanvas(part.width, part.height);
      to.putImageData(
        new ImageData(
          part.data as Uint8ClampedArray<ArrayBuffer>,
          part.width,
          part.height,
        ),
        0,
        0,
      );
      ctx.drawImage(canvas, part.x, part.y);
    },
  );
  ctx.restore();
}
