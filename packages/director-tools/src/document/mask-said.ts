// A layer's mask as an agent reads it and names its parts: each part by its
// place among them, 1 the first drawn, the same list a person has.

import type { JsonObject } from '@photo/director-mcp';
import {
  askedOfRow,
  isStepLocked,
  type MaskNow,
  type MaskRow,
  maskNow,
  maskRows,
  maskStepOf,
  type PhotoDocument,
} from '@photo/doc';
import type { AreaShape } from '@photo/engine';

import { describeArea, foundBy } from './area-said';

/** All but a thing, as that thing. */
const insideOf = (shape: AreaShape): AreaShape =>
  shape.kind === 'area' && shape.area.invert && shape.area.parts.length === 1
    ? shape.area.parts[0].shape
    : shape;

function rowSaid(row: MaskRow): string {
  const { shape, op, soft, off } = row;
  const more = [
    ...(soft ? [`soft ${Math.round(soft * 100) / 100}`] : []),
    ...(off ? ['off'] : []),
  ];
  const end = more.length ? ` (${more.join(', ')})` : '';
  if (row.role === 'brush') {
    const count = shape.kind === 'paint' ? shape.strokes.length : 0;
    return `brush over those before: ${count} stroke${count === 1 ? '' : 's'}${end}`;
  }
  if (row.role === 'edge') {
    const { shapes: _, ...how } =
      shape.kind === 'area' ? describeArea(shape.area) : {};
    return `edge of those before: ${JSON.stringify(how)}${end}`;
  }
  // What it was looked for by, when it is kept as found; else what it is.
  const asked = askedOfRow(row) ?? shape;
  const own = insideOf(asked);
  const outside = row.outside !== (own !== asked);
  const kept = shape.kind === 'pixels' || shape.kind === 'moved';
  const name =
    own.kind === 'pixels'
      ? 'pixels'
      : own.kind === 'layer'
        ? `shape of ${own.id}`
        : `${own.kind}${foundBy(own)}${kept || !askedOfRow(row) ? '' : ' (follows)'}`;
  return `${op === 'add' ? '' : `${op} `}${outside ? 'all but ' : ''}${name}${end}`;
}

/** The mask of a step or layer in get_photo: its parts, and what holds for all of it; null for none. */
export function maskSaid(photo: PhotoDocument, id: string): JsonObject | null {
  const mask = maskNow(photo, id);
  if (!mask || mask === 'brightness' || mask.is !== 'parts') return null;
  return {
    parts: maskRows(mask).map(rowSaid),
    ...(mask.off ? { off: true } : {}),
    ...(mask.invert ? { inverted: true } : {}),
    ...(mask.feather ? { feather: mask.feather } : {}),
    ...(mask.density === undefined ? {} : { density: mask.density }),
  };
}

/** The mask of `layer`, to change or, with `read`, only to read; throws why it can't be. */
export function maskToChange(
  photo: PhotoDocument,
  layer: string,
  read = false,
): MaskNow {
  const step = maskStepOf(photo, layer);
  const mask = step && maskNow(photo, layer);
  if (!mask) {
    throw new Error(`${layer} takes no mask, or is no layer (get_photo).`);
  }
  if (mask === 'brightness') {
    throw new Error(
      `${layer} shows by how light another layer is: release that first (clip, by null).`,
    );
  }
  if (!read && isStepLocked(photo, step)) {
    throw new Error(`${layer} is locked: unlock it first (layer).`);
  }
  return mask;
}

/** Part `part` (1 the first) of `layer`'s mask; throws when there is none. */
export function partOf(
  photo: PhotoDocument,
  layer: string,
  part: number | null | undefined,
): MaskRow {
  const rows = maskRows(maskToChange(photo, layer));
  if (!part) throw new Error('Give the part: its number in get_photo’s mask.');
  const row = rows[part - 1];
  if (!row) {
    throw new Error(
      `The mask of ${layer} has ${rows.length} parts, no part ${part}.`,
    );
  }
  return row;
}
