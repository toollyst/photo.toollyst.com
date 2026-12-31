import type { Size } from '../../core/types';
import { edgeMask, edgeStrength } from '../../filters/detail';
import { fitted, Shrunk } from '../../filters/shrunk';
import { breath } from '../../render/breath';
import { keptBriefly } from '../../render/briefly';
import { reading } from '../../render/cache';
import { createCanvas } from '../../render/canvas';
import { scaledSize } from '../../render/screen/copy-sizes';
import type { Desk } from '../define';

/*
 * Worker only. A large photo's edges as its smaller copy is masked by them.
 * An edge is a difference between pixels next to each other, which a copy
 * made smaller changes: a portrait's masks more, fine texture's nothing at
 * all. So the copy's mask comes from the photo's own pixels, averaged down:
 * the mask the full-size run drew, as it was; or, for a masking not drawn
 * at full size yet (dragged), how strong the edges are there. Until either
 * is there the copy goes by its own.
 */

/** Rows of the photo looked at between two breaths. */
const ROWS = 96;
/** Kept while the photo is at hand: a drag of the slider starts with them. */
const KEPT_MS = 5 * 60_000;

type Mask = { masking: number; radius: number; data: Float32Array };
type Edges = {
  /** The photo, and what the picture sharpened is made from. */
  photo: object;
  under: string;
  size: Size;
  strength?: Float32Array;
  mask?: Mask;
  /** The strength is being measured. */
  measuring?: boolean;
};

const edges = keptBriefly<Edges>(
  'sharpening edges',
  ({ strength, mask }) =>
    (strength?.byteLength ?? 0) + (mask?.data.byteLength ?? 0),
  KEPT_MS,
);

const keptFor = ({ photo, under }: Pick<Desk, 'photo' | 'under'>) => {
  const last = edges.last();
  return last?.photo === photo && last.under === under ? last : null;
};

/** The mask of a copy's pixels from the photo's own edges; null while they aren't known (they are looked for, and the copy drawn again). */
export function maskFromOriginal(
  desk: Pick<Desk, 'photo' | 'under' | 'original' | 'unfinished' | 'again'>,
  { width, height }: Size,
  { masking, radius, reach }: Omit<Mask, 'data'> & { reach: number },
): Float32Array | null {
  const size = { width, height };
  const known = keptFor(desk);
  if (known?.mask?.masking === masking && known.mask.radius === radius) {
    return fitted(known.mask.data, known.size, size);
  }
  if (known?.strength) {
    const strength = fitted(known.strength, known.size, size);
    return edgeMask(strength, width, height, masking, reach);
  }
  if (known?.measuring) desk.unfinished?.();
  else measure(desk, size);
  return null;
}

/** Looks for the edges of the picture under the layer at full size, a few rows at a time. */
function measure(desk: Parameters<typeof maskFromOriginal>[0], size: Size) {
  const original = desk.original();
  if (!original) return;
  const { photo, under } = desk;
  const mine: Edges = { photo, under, size, measuring: true };
  edges.keep(mine);
  desk.unfinished?.();
  original
    .then((picture) =>
      reading([picture], async () => {
        const { width, height } = picture;
        const strength = new Shrunk(picture, size);
        const [, rows] = createCanvas(width, Math.min(height, ROWS + 2));
        rows.globalCompositeOperation = 'copy';
        for (let top = 0; top < height; top += ROWS) {
          await breath();
          // Another picture is sharpened by now.
          if (edges.last() !== mine) return;
          const from = Math.max(0, top - 1);
          const tall = Math.min(height, top + ROWS + 1) - from;
          rows.drawImage(picture, 0, -from);
          const { data } = rows.getImageData(0, 0, width, tall);
          const kept = Math.min(ROWS, height - top);
          strength.add(
            edgeStrength(data, width, tall),
            from,
            top - from,
            top - from + kept,
          );
        }
        mine.strength = strength.done();
      }),
    )
    .catch(() => {
      // The copy keeps its own mask.
    })
    .finally(() => {
      mine.measuring = false;
      if (edges.last() !== mine) return;
      edges.keep(mine);
      desk.again();
    });
}

/**
 * What a full-size run drew, kept for the copy as its rows come: `add` the
 * strength and the mask of each band (`from` to `end` of it, its first row
 * the picture's `top`), then `done`. Null when the photo has no copy.
 */
export function rememberEdges(
  desk: Desk | undefined,
  { width, height }: Size,
  { masking, radius }: Omit<Mask, 'data'>,
) {
  if (!desk || desk.copyScale >= 1 || masking <= 0) return null;
  const { photo, under } = desk;
  const whole = { width, height };
  const size = scaledSize(whole, desk.copyScale);
  const strength = new Shrunk(whole, size);
  const mask = new Shrunk(whole, size);
  return {
    add(
      band: { strength: Float32Array; mask: Float32Array },
      top: number,
      { from, end }: { from: number; end: number },
    ) {
      strength.add(band.strength, top, from, end);
      mask.add(band.mask, top, from, end);
    },
    done() {
      edges.keep({
        photo,
        under,
        size,
        strength: strength.done(),
        mask: { masking, radius, data: mask.done() },
      });
    },
  };
}
