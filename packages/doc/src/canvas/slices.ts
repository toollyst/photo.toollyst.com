import type { Piece } from '@photo/engine';

import type { DocumentLayout, PhotoDocument, Slice, Step } from '../document';
import type { Edit } from '../edit';
import {
  EXPORT_MIME,
  type ExportFormat,
  LEAST_SCREEN_SCALE,
  MOST_SCREEN_SCALE,
  type ScreenScale,
} from '../files/export-settings';
import { groupChain, inGroup, zoneSpans } from '../read';
import { withLayout } from './guides';

/*
 * Parts of the picture saved as files of their own: Photoshop's slices (a
 * box, or the box around what a layer draws, cut from the finished
 * picture) and Illustrator's assets (a layer alone on clear, cut to what
 * it draws), at the sizes and formats asked (Illustrator's Asset Export:
 * 1x, 2x … each with its suffix). Kept in the layout, never drawn in the
 * picture; a box moves with the canvas as guides do. Each change one undo.
 */

/** Saved once, at its size, as a PNG, when no sizes are set. */
export const DEFAULT_SLICE_SCALES: readonly ScreenScale[] = [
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

/** The sizes the slices save at. */
export const sliceScalesOf = (photo: Pick<PhotoDocument, 'layout'>) =>
  layoutOf(photo).sliceScales ?? DEFAULT_SLICE_SCALES;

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
      ? { of: input.of, ...(input.alone ? { alone: true } : {}) }
      : { box: wholeBox(input.box as Box) }),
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
  const next: Slice = {
    id: now.id,
    name: cleanName(change.name) || now.name,
    ...(of
      ? {
          of,
          ...((change.alone ?? now.alone) ? { alone: true } : {}),
        }
      : { box: wholeBox(change.box ?? (now.box as Box)) }),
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

/** The sizes the slices save at (Illustrator's 1x, 2x …), or (null) once as PNG. */
export function setSliceScales(
  photo: PhotoDocument,
  scales: readonly ScreenScale[] | null,
): Edit<true> | null {
  const { sliceScales: _old, ...rest } = layoutOf(photo);
  const clean = (scales ?? [])
    .filter((each) => Number.isFinite(each.scale) && each.scale > 0)
    .map((each) => ({
      // As far as Export for Screens (RT-139; was 0.1–4).
      scale: Math.min(
        MOST_SCREEN_SCALE,
        Math.max(LEAST_SCREEN_SCALE, each.scale),
      ),
      suffix: each.suffix.trim().slice(0, 40),
      format: each.format,
    }));
  return withLayout(
    photo,
    'Slice sizes',
    clean.length ? { ...rest, sliceScales: clean } : rest,
    true,
  );
}

/* ---------- saving them ---------- */

/** The encode step a slice's file takes: its own format, PNG when it keeps the photo's. */
export function sliceEncode(format: ExportFormat): {
  toolId: string;
  values: Record<string, unknown>;
} {
  return {
    toolId: 'layer:encode',
    values: {
      mode: 'quality',
      format: EXPORT_MIME[format === 'keep' ? 'png' : format],
      quality: 92,
    },
  };
}

/** Whether a step draws as part of layer `id` alone: in it, or the board of a layer it is on. */
function partOf(photo: PhotoDocument, step: Step, id: string) {
  if (step.id === id || inGroup(photo, step, id)) return true;
  const target = photo.groups[id]
    ? groupChain(photo.groups, photo.groups[id].parent)
    : groupChain(
        photo.groups,
        photo.steps.find((each) => each.id === id)?.groupId,
      );
  return (
    step.toolId === 'layer:board' &&
    !!step.groupId &&
    target.includes(step.groupId)
  );
}

/**
 * The document a slice export renders, apart from the photo: the layers
 * drawn `scale` times as large (so lines stay sharp), the photo's own
 * output left out for a lossless PNG, and with `alone` only that layer
 * (and the boards it is on) shown. The canvas steps stay as they are.
 */
export function sliceRender(
  photo: PhotoDocument,
  { scale = 1, alone }: { scale?: number; alone?: string } = {},
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const spans = zoneSpans(photo);
  const canvas = photo.steps.slice(0, spans.canvas[1]);
  const layers = photo.steps
    .slice(...spans.layer)
    .map((step) =>
      !alone
        ? step
        : partOf(photo, step, alone)
          ? step.id === alone
            ? { ...step, enabled: true }
            : step
          : { ...step, enabled: false },
    );
  const sized: Step[] =
    scale === 1
      ? []
      : [
          {
            id: 'slice:scale',
            enabled: true,
            toolId: 'layer:resize',
            values: { mode: 'scale', scale: Math.round(scale * 10000) / 100 },
          },
        ];
  // The layer is shown even when it is hidden, as are the layers it is on.
  const shown = alone
    ? groupChain(
        photo.groups,
        photo.groups[alone]
          ? alone
          : photo.steps.find((step) => step.id === alone)?.groupId,
      )
    : [];
  const groups = Object.fromEntries(
    Object.entries(photo.groups).map(([id, group]) => [
      id,
      shown.includes(id) ? { ...group, enabled: true } : group,
    ]),
  );
  return {
    steps: [
      ...canvas,
      ...sized,
      ...layers,
      {
        id: 'slice:file',
        enabled: true,
        ...sliceEncode('png'),
      } as Step,
    ],
    groups,
  };
}

/** The box slices as pieces of the picture `scale` times as large, named. */
export function slicePieces(slices: readonly Slice[], scale = 1): Piece[] {
  return slices.flatMap((slice) => {
    if (!slice.box) return [];
    const { x, y, width, height } = slice.box;
    const left = Math.round(x * scale);
    const top = Math.round(y * scale);
    return [
      {
        name: slice.name,
        x: left,
        y: top,
        width: Math.max(1, Math.round((x + width) * scale) - left),
        height: Math.max(1, Math.round((y + height) * scale) - top),
      },
    ];
  });
}
