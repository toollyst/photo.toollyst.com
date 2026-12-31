import { gridPieces } from '@photo/engine';

import type {
  DocumentLayout,
  PhotoDocument,
  Slice,
  SliceScale,
} from '../document';
import type { Edit } from '../edit';
import {
  LEAST_SCREEN_SCALE,
  MOST_SCREEN_SCALE,
} from '../files/export-settings';
import { withLayout } from './guides';

/*
 * Parts of the picture saved as files of their own: Photoshop's slices (a
 * box, or the box around what a layer draws, cut from the finished
 * picture) and Illustrator's assets (a layer alone on clear, cut to what
 * it draws), at the sizes and formats asked (Illustrator's Asset Export:
 * 1x, 2x … each with its suffix). Kept in the layout, never drawn in the
 * picture; a box moves with the canvas as guides do. Each change one undo.
 * What they save as is `slice-files.ts`.
 */

/** Saved once, at its size, as a PNG, when no sizes are set. */
export const DEFAULT_SLICE_SCALES: readonly SliceScale[] = [
  { scale: 1, suffix: '', format: 'png' },
];

type Box = NonNullable<Slice['box']>;

const layoutOf = (photo: Pick<PhotoDocument, 'layout'>): DocumentLayout =>
  photo.layout ?? {};

/** Whether `id` is a step or a layer (group) of the photo. */
const isLayer = (photo: PhotoDocument, id: string) =>
  !!photo.groups[id] || photo.steps.some((step) => step.id === id);

/** The photo's slices whose layers are still there; as many as it has. */
export function slicesOf(photo: PhotoDocument): Slice[] {
  const slices = layoutOf(photo).slices ?? [];
  if (!slices.some((slice) => slice.of)) return slices;
  const steps = new Set(photo.steps.map((step) => step.id));
  return slices.filter(
    (slice) => !slice.of || !!photo.groups[slice.of] || steps.has(slice.of),
  );
}

/** The sizes the slices save at; a slice's own where it has some. */
export const sliceScalesOf = (
  photo: Pick<PhotoDocument, 'layout'>,
  slice?: Pick<Slice, 'scales'>,
): readonly SliceScale[] =>
  slice?.scales ?? layoutOf(photo).sliceScales ?? DEFAULT_SLICE_SCALES;

const withSlices = (photo: PhotoDocument, slices: Slice[]): DocumentLayout => {
  const { slices: _old, ...rest } = layoutOf(photo);
  return slices.length ? { ...rest, slices } : rest;
};

/** A box on whole pixels, at least one each way. */
const wholeBox = (box: Box): Box => {
  const x = Math.round(box.x);
  const y = Math.round(box.y);
  return {
    x,
    y,
    width: Math.max(1, Math.round(box.x + box.width) - x),
    height: Math.max(1, Math.round(box.y + box.height) - y),
  };
};

/** An asset's room, at least a pixel each way. */
const wholeRoom = ({ width, height }: { width: number; height: number }) => ({
  width: Math.max(1, Math.round(width)),
  height: Math.max(1, Math.round(height)),
});

/** A slice's name, as long as given (RT-139; was 80). */
const cleanName = (name: string | undefined) => name?.trim();

/**
 * Names "Slice n", each the first n no slice is called: the names taken so
 * far, and the n to look from (never back, so naming many stays linear).
 */
function namer(slices: readonly Slice[]) {
  const names = new Set(slices.map((slice) => slice.name));
  let n = 1;
  return () => {
    while (names.has(`Slice ${n}`)) n++;
    const name = `Slice ${n}`;
    names.add(name);
    return name;
  };
}

/** A layer's name: its own, or the layer a step is on. */
function layerName(photo: PhotoDocument, id: string) {
  const group =
    photo.groups[id] ??
    photo.groups[photo.steps.find((step) => step.id === id)?.groupId ?? ''];
  return group?.name;
}

export type SliceInput = {
  name?: string;
  /** Its box in the canvas's pixels. */
  box?: Box;
  /** Or the layer whose drawing it is. */
  of?: string;
  /** With `of`: that layer alone on clear (an asset). */
  alone?: boolean;
  /** With `alone`: just this large at 1x (`Slice.room`); null as large as what it draws. */
  room?: { width: number; height: number } | null;
  /** Sizes of its own; null those of all. */
  scales?: readonly SliceScale[] | null;
};

/** Its own sizes, cleaned; nothing for none. */
const ownScales = (scales: readonly SliceScale[] | null | undefined) => {
  const clean = cleanScales(scales ?? []);
  return clean.length ? { scales: clean } : {};
};

/**
 * A new slice: a box, or a layer's (named after it unless named); its id.
 * Null for neither, or a layer that isn't there. No count limit.
 */
export function addSlice(
  photo: PhotoDocument,
  input: SliceInput,
): Edit<string> | null {
  const slices = slicesOf(photo);
  if (input.of ? !isLayer(photo, input.of) : !input.box) return null;
  const id = crypto.randomUUID();
  const slice: Slice = {
    id,
    name:
      cleanName(input.name) ||
      (input.of && layerName(photo, input.of)) ||
      namer(slices)(),
    ...(input.of
      ? {
          of: input.of,
          ...(input.alone ? { alone: true } : {}),
          ...(input.alone && input.room ? { room: wholeRoom(input.room) } : {}),
        }
      : { box: wholeBox(input.box as Box) }),
    ...ownScales(input.scales),
  };
  const label = input.alone ? 'New asset' : 'New slice';
  return withLayout(photo, label, withSlices(photo, [...slices, slice]), id);
}

/** A slice renamed, moved to another box or layer, or made alone or not. */
export function changeSlice(
  photo: PhotoDocument,
  id: string,
  change: SliceInput,
): Edit<true> | null {
  const slices = slicesOf(photo);
  const now = slices.find((slice) => slice.id === id || slice.name === id);
  if (!now) return null;
  if (change.of && !isLayer(photo, change.of)) return null;
  const of = change.box ? undefined : (change.of ?? now.of);
  const alone = !!of && (change.alone ?? now.alone);
  const room = change.room === undefined ? now.room : change.room;
  const next: Slice = {
    id: now.id,
    name: cleanName(change.name) || now.name,
    ...(of
      ? {
          of,
          ...(alone ? { alone: true } : {}),
          ...(alone && room ? { room: wholeRoom(room) } : {}),
        }
      : { box: wholeBox(change.box ?? (now.box as Box)) }),
    ...ownScales(change.scales === undefined ? now.scales : change.scales),
  };
  return withLayout(
    photo,
    'Change slice',
    withSlices(
      photo,
      slices.map((slice) => (slice === now ? next : slice)),
    ),
    true,
  );
}

/**
 * Each of these layers (steps or groups) an asset of its own, named after
 * it; one that is an asset already stays as it is. The assets' ids, null
 * when none of them is a layer. One undo.
 */
export function addAssets(
  photo: PhotoDocument,
  layers: readonly string[],
): Edit<string[]> | null {
  let at = photo;
  let last: Edit<string> | null = null;
  const ids: string[] = [];
  for (const of of layers) {
    const there = slicesOf(at).find((slice) => slice.of === of && slice.alone);
    if (there) {
      ids.push(there.id);
      continue;
    }
    const made = addSlice(at, { of, alone: true });
    if (!made) continue;
    last = made;
    at = { ...at, layout: made.layout };
    ids.push(made.result);
  }
  return last && { ...last, label: 'New asset', result: ids };
}

/** These boxes moved by whole pixels; a layer's stays with its layer. Null when none is a box. */
export function moveSlices(
  photo: PhotoDocument,
  ids: readonly string[],
  by: { x: number; y: number },
): Edit<true> | null {
  const slices = slicesOf(photo);
  const which = new Set(ids);
  if (!slices.some((slice) => slice.box && which.has(slice.id))) return null;
  return withLayout(
    photo,
    'Move slice',
    withSlices(
      photo,
      slices.map((slice) =>
        slice.box && which.has(slice.id)
          ? {
              ...slice,
              box: wholeBox({
                ...slice.box,
                x: slice.box.x + by.x,
                y: slice.box.y + by.y,
              }),
            }
          : slice,
      ),
    ),
    true,
  );
}

/** Copies of these boxes where they are, over the rest; their ids, in the order asked. Null when none is a box. */
export function copySlices(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit<string[]> | null {
  const slices = slicesOf(photo);
  const names = new Set(slices.map((slice) => slice.name));
  const nextName = namer(slices);
  const made = ids.flatMap((id): Slice[] => {
    const slice = slices.find((each) => each.id === id);
    if (!slice?.box) return [];
    // "Header 2" of a "Header"; "Slice 4" of a "Slice 1".
    const base = slice.name.replace(/ \d+$/, '');
    let name = base === 'Slice' ? nextName() : '';
    for (let n = 2; !name; n++) {
      if (!names.has(`${base} ${n}`)) name = `${base} ${n}`;
    }
    names.add(name);
    return [{ ...slice, id: crypto.randomUUID(), name }];
  });
  if (!made.length) return null;
  return withLayout(
    photo,
    'Copy slice',
    withSlices(photo, [...slices, ...made]),
    made.map((slice) => slice.id),
  );
}

/**
 * The canvas (`frame` pixels), or a box slice of it (`within`), cut in
 * `columns` × `rows` that leave nothing out and lie over nothing: Photoshop's
 * Divide Slice. They take the place of that one, named after it, or of all
 * the box slices. Their ids, left to right and top to bottom; null for one
 * that isn't a box.
 */
export function divideSlices(
  photo: PhotoDocument,
  frame: { width: number; height: number },
  {
    columns,
    rows,
    within = null,
  }: { columns: number; rows: number; within?: string | null },
): Edit<string[]> | null {
  const slices = slicesOf(photo);
  const cut = within === null ? null : slices.find(({ id }) => id === within);
  if (within !== null && !cut?.box) return null;
  const box = cut?.box ?? { x: 0, y: 0, ...frame };
  const clamp = (n: number, side: number) =>
    Math.min(Math.max(1, Math.round(n)), side);
  const cells = gridPieces(
    box,
    clamp(columns, box.width),
    clamp(rows, box.height),
  );
  const kept = slices.filter((slice) => (cut ? slice !== cut : slice.of));
  const nextName = namer(kept);
  const own = cut && !/^Slice \d+$/.test(cut.name) ? cut.name : null;
  const made = cells.map(
    ({ x, y, width, height }, i): Slice => ({
      ...(cut?.scales ? { scales: cut.scales } : {}),
      id: crypto.randomUUID(),
      name: own ? (cells.length > 1 ? `${own} ${i + 1}` : own) : nextName(),
      box: { x: box.x + x, y: box.y + y, width, height },
    }),
  );
  const at = cut ? slices.indexOf(cut) : kept.length;
  return withLayout(
    photo,
    'Divide slice',
    withSlices(photo, [...kept.slice(0, at), ...made, ...kept.slice(at)]),
    made.map((slice) => slice.id),
  );
}

/** Slices taken away (by id or name), or every slice. */
export function removeSlices(
  photo: PhotoDocument,
  ids?: readonly string[],
): Edit<number> | null {
  const slices = slicesOf(photo);
  const gone = new Set(ids);
  const kept = ids
    ? slices.filter((slice) => !gone.has(slice.id) && !gone.has(slice.name))
    : [];
  if (kept.length === slices.length) return null;
  return withLayout(
    photo,
    'Delete slices',
    withSlices(photo, kept),
    slices.length - kept.length,
  );
}

/**
 * Photoshop's Slices From Guides: the box slices made again, one for each
 * cell the guides cut the canvas (`frame` pixels) into, left to right and
 * top to bottom; a layer's slices stay. Null when there are no guides.
 */
export function slicesFromGuides(
  photo: PhotoDocument,
  frame: { width: number; height: number },
): Edit<number> | null {
  const guides = layoutOf(photo).guides ?? [];
  if (!guides.length) return null;
  const cuts = (axis: 'x' | 'y', size: number) => [
    0,
    ...[
      ...new Set(
        guides
          .filter((guide) => guide.axis === axis)
          .map((guide) => Math.round(guide.at))
          .filter((at) => at > 0 && at < size),
      ),
    ].sort((a, b) => a - b),
    size,
  ];
  const xs = cuts('x', frame.width);
  const ys = cuts('y', frame.height);
  const kept = slicesOf(photo).filter((slice) => slice.of);
  const nextName = namer(kept);
  const made: Slice[] = [];
  for (let row = 0; row < ys.length - 1; row++) {
    for (let column = 0; column < xs.length - 1; column++) {
      made.push({
        id: crypto.randomUUID(),
        name: nextName(),
        box: {
          x: xs[column],
          y: ys[row],
          width: xs[column + 1] - xs[column],
          height: ys[row + 1] - ys[row],
        },
      });
    }
  }
  return withLayout(
    photo,
    'Slices from guides',
    withSlices(photo, [...kept, ...made]),
    made.length,
  );
}

/** Sizes as given, those that can be; as far as Export for Screens (RT-139; was 0.1–4). */
const cleanScales = (scales: readonly SliceScale[]): SliceScale[] =>
  scales
    .filter((each) => Number.isFinite(each.scale) && each.scale > 0)
    .map((each) => ({
      scale: Math.min(
        MOST_SCREEN_SCALE,
        Math.max(LEAST_SCREEN_SCALE, each.scale),
      ),
      suffix: each.suffix.trim().slice(0, 40),
      format: each.format,
    }));

/** The sizes the slices save at (Illustrator's 1x, 2x …), or (null) once as PNG. */
export function setSliceScales(
  photo: PhotoDocument,
  scales: readonly SliceScale[] | null,
): Edit<true> | null {
  const { sliceScales: _old, ...rest } = layoutOf(photo);
  const clean = cleanScales(scales ?? []);
  return withLayout(
    photo,
    'Slice sizes',
    clean.length ? { ...rest, sliceScales: clean } : rest,
    true,
  );
}
