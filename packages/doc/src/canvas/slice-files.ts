import type { Piece, Size } from '@photo/engine';
import type { PhotoDocument, Slice, SliceScale, Step } from '../document';
import { EXPORT_MIME } from '../files/export-settings';
import { fitFileName } from '../files/file-name';
import { transformSteps, unionOf } from '../layers/transform';
import { groupChain, inGroup, zoneSpans } from '../read';
import { ARTBOARDS_TOOL } from './artboards';
import { layerBounds } from './guides';
import { reframeSteps } from './reframe';
import { sliceScalesOf, slicesOf } from './slices';

/*
 * The files slices and assets save as: what each is called and how large it
 * is, known before any is made, and the documents that draw them. Boxes
 * beside each other share their edge at any size, so the files put side by
 * side are the picture again; an asset is as many times its 1x size as
 * asked, wherever its layer lies.
 */

type Format = Exclude<SliceScale['format'], 'keep'>;

const EXTENSIONS: Record<Format, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  tiff: 'tiff',
  pdf: 'pdf',
  svg: 'svg',
};

/** One file a slice saves as. */
export type SliceFile = {
  slice: Slice;
  /** Its name in a folder with the others, its extension too. */
  name: string;
  /** Its size: in pixels, or a vector's own units. */
  width: number;
  height: number;
  format: Format;
  /** How many times as large the picture is drawn for it. */
  scale: number;
  /** Where it is on that picture; past its edges is clear. */
  box: Piece;
  /** How far its layer is moved for its edge to be on a whole pixel of that picture (`sliceLayer`). */
  by: XY;
  /** What its layer draws, at 1x; none for a box. */
  layer?: NonNullable<LayerBox>;
};

type XY = { x: number; y: number };
const STILL: XY = { x: 0, y: 0 };

/** What a layer draws at 1x (`sliceLayer`), in pixels of the canvas; null for nothing. */
export type LayerBox = Omit<Piece, 'name'> | null;

/** Where a slice lies on the picture `scale` times as large, and that scale; null when its layer draws nothing. */
function cutOf(
  slice: Slice,
  scale: number,
  drawn: ReadonlyMap<string, LayerBox>,
): Pick<SliceFile, 'box' | 'scale' | 'by' | 'layer'> | null {
  if (slice.box) {
    const { x, y, width, height } = slice.box;
    const left = Math.round(x * scale);
    const top = Math.round(y * scale);
    const box = {
      x: left,
      y: top,
      width: Math.max(1, Math.round((x + width) * scale) - left),
      height: Math.max(1, Math.round((y + height) * scale) - top),
    };
    return { box, scale, by: STILL };
  }
  const layer = drawn.get(slice.of ?? '');
  if (!layer) return null;
  // Smaller where the layer is larger than its room, then in its middle.
  const { room = layer } = slice;
  const drawnAt =
    scale * Math.min(1, room.width / layer.width, room.height / layer.height);
  const along = (at: number, side: number, wide: number) => {
    const from = Math.round(at * drawnAt);
    const size = Math.max(1, Math.round(wide * scale));
    return {
      size,
      from: from + Math.round((side * drawnAt - size) / 2),
      by: slice.alone ? from / drawnAt - at : 0,
    };
  };
  const x = along(layer.x, layer.width, room.width);
  const y = along(layer.y, layer.height, room.height);
  return {
    box: { x: x.from, y: y.from, width: x.size, height: y.size },
    scale: drawnAt,
    by: { x: x.by, y: y.by },
    layer,
  };
}

/** "Logo@2x.png", then "Logo@2x-2.png" when two would share a name. */
function fileNamer() {
  const used = new Set<string>();
  return (stem: string, extension: string) => {
    const clean = stem.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'slice';
    // Cut to fit by bytes, the number and extension kept (RT-163).
    let name = fitFileName(clean, `.${extension}`);
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      name = fitFileName(clean, `-${n}.${extension}`);
    }
    used.add(name.toLowerCase());
    return name;
  };
}

/** A slice's sizes: as vectors only once, a size being nothing to them. */
const sizesOf = (photo: PhotoDocument, slice: Slice) => {
  const sizes = sliceScalesOf(photo, slice).map(({ format, ...size }) => ({
    ...size,
    format: format === 'keep' ? ('png' as const) : format,
  }));
  const vector = sizes.findIndex(({ format }) => format === 'svg');
  return sizes.flatMap((size, i) =>
    size.format !== 'svg'
      ? [size]
      : i === vector
        ? [{ ...size, scale: 1, suffix: '' }]
        : [],
  );
};

/**
 * Every file the photo's slices (those of these ids or names, else all)
 * save as: all of them at their first size, then at their second. `drawn`
 * is what each layer a slice is of draws (`layerBox`); one that draws
 * nothing, or isn't in it, makes none.
 */
export function sliceFilesOf(
  photo: PhotoDocument,
  drawn: ReadonlyMap<string, LayerBox>,
  which?: readonly string[],
): SliceFile[] {
  const asked = slicesOf(photo)
    .filter(
      ({ id, name }) => !which || which.includes(id) || which.includes(name),
    )
    .map((slice) => ({ slice, sizes: sizesOf(photo, slice) }));
  const nameOf = fileNamer();
  const most = Math.max(0, ...asked.map(({ sizes }) => sizes.length));
  return Array.from({ length: most }, (_, k) =>
    asked.flatMap(({ slice, sizes }): SliceFile[] => {
      const size = sizes[k];
      const cut = size && cutOf(slice, size.scale, drawn);
      if (!cut) return [];
      const { format, suffix } = size;
      const { width, height } = cut.box;
      const name = nameOf(`${slice.name}${suffix}`, EXTENSIONS[format]);
      return [{ slice, name, width, height, format, ...cut }];
    }),
  ).flat();
}

/** The photo with layer `id` (a step or a group) shown though it is hidden, as are the layers it is on. */
function shown(photo: PhotoDocument, id: string): PhotoDocument {
  const step = photo.steps.find((each) => each.id === id);
  const on = groupChain(photo.groups, photo.groups[id] ? id : step?.groupId);
  if (step?.enabled !== false && on.every((g) => photo.groups[g].enabled)) {
    return photo;
  }
  return {
    ...photo,
    steps: photo.steps.map((each) =>
      each === step ? { ...each, enabled: true } : each,
    ),
    groups: Object.fromEntries(
      Object.entries(photo.groups).map(([key, group]) => [
        key,
        on.includes(key) ? { ...group, enabled: true } : group,
      ]),
    ),
  };
}

/**
 * The photo with layer `id` (a step or a group) moved to the nearest whole
 * pixel, by less than one, to be drawn alone: a thing 64 px wide is a file of 64,
 * its edges sharp, though it lies between pixels on the canvas. `by`: that
 * much further, in pixels.
 */
export function sliceLayer(
  photo: PhotoDocument,
  id: string,
  size: Size,
  by: XY = STILL,
): PhotoDocument {
  // One that is hidden has no box.
  const at = shown(photo, id);
  const box = unionOf(layerBounds(at, size, [id]).map((each) => each.box));
  if (!box) return photo;
  const across = Math.round(box.x) - box.x + by.x;
  const down = Math.round(box.y) - box.y + by.y;
  if (Math.abs(across) + Math.abs(down) < 1e-4) return photo;
  const from = {
    x: box.x / size.width,
    y: box.y / size.height,
    width: box.width / size.width,
    height: box.height / size.height,
  };
  const to = {
    ...from,
    x: from.x + across / size.width,
    y: from.y + down / size.height,
  };
  const moved = transformSteps(at, [id], { from, to, size });
  return moved ? { ...at, steps: moved.steps } : photo;
}

/** The steps layer `id` is drawn alone by, the canvas's own among them: the same ones, the same drawing. */
export const sliceStepsOf = (photo: PhotoDocument, id: string): Step[] => {
  const [, end] = zoneSpans(photo).canvas;
  return photo.steps.filter((step, i) => i < end || partOf(photo, step, id));
};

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

type Box = Omit<Piece, 'name'>;

/**
 * Layer `id` drawn alone, `scale` times as large, on `part` of the canvas
 * (in pixels that large) and no more, however large the canvas is: how
 * large the clear picture is that it is drawn on, and the document. As
 * `sliceRender` draws it alone on all of it.
 */
export function layerPart(
  photo: PhotoDocument,
  id: string,
  frame: Size,
  part: Box,
  {
    scale = 1,
    boxes,
    format,
  }: { scale?: number; boxes: readonly Piece[]; format?: Format },
): { size: Size; document: Pick<PhotoDocument, 'steps' | 'groups'> } {
  const at = shown(photo, id);
  const [, end] = zoneSpans(photo).canvas;
  const steps = reframeSteps(at, {
    from: frame,
    to: { width: part.width / scale, height: part.height / scale },
    at: { x: -part.x / scale, y: -part.y / scale },
  }).slice(end);
  return {
    size: { width: part.width, height: part.height },
    document: sliceRender({ ...at, steps }, { alone: id, format, boxes }),
  };
}

/** Room left round a layer drawn alone, in pixels at 1x, for what looks past its edge. */
const ASIDE = 8;

/** An asset's file, drawn on its layer's own part of the canvas (`layerPart`). */
export function assetRender(
  photo: PhotoDocument,
  { slice, layer, scale, by, box, format }: SliceFile,
  frame: Size,
): ReturnType<typeof layerPart> | null {
  if (!layer || !slice.of) return null;
  /** Where the part begins and how long it is. */
  const along = (from: number, side: number, whole: number, of: number) => {
    // None past the canvas's edge: what of the layer lies there isn't seen.
    const room = (free: number) =>
      Math.floor(Math.min(ASIDE, Math.max(0, free)) * scale);
    const before = room(from);
    const after = room(whole - from - side);
    return {
      start: Math.round((from + of) * scale) - before,
      size: Math.ceil(side * scale) + before + after,
    };
  };
  const x = along(layer.x, layer.width, frame.width, by.x);
  const y = along(layer.y, layer.height, frame.height, by.y);
  const part = { x: x.start, y: y.start, width: x.size, height: y.size };
  return layerPart(
    sliceLayer(photo, slice.of, frame, by),
    slice.of,
    frame,
    part,
    {
      scale,
      format,
      boxes: [{ ...box, x: box.x - part.x, y: box.y - part.y }],
    },
  );
}

/**
 * The document that draws slices, apart from the photo: the layers drawn
 * `scale` times as large (so lines stay sharp), cut in `boxes`, a file each
 * in `format`, and with `alone` only that layer (and the boards it is on)
 * shown, though it is hidden. The canvas steps stay as they are.
 */
export function sliceRender(
  photo: PhotoDocument,
  {
    scale = 1,
    alone,
    boxes,
    format = 'png',
  }: {
    scale?: number;
    alone?: string;
    /** The whole picture as one file when none are said. */
    boxes?: readonly Piece[];
    format?: Format;
  } = {},
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const { steps, groups } = alone ? shown(photo, alone) : photo;
  const spans = zoneSpans(photo);
  const canvas = steps.slice(0, spans.canvas[1]);
  const layers = steps
    .slice(...spans.layer)
    .map((step) =>
      !alone
        ? step
        : partOf(photo, step, alone)
          ? step
          : { ...step, enabled: false },
    );
  const step = (
    id: string,
    toolId: string,
    values: Record<string, unknown>,
  ): Step => ({ id: `slice:${id}`, enabled: true, toolId, values }) as Step;
  return {
    steps: [
      ...canvas,
      ...(scale === 1
        ? []
        : [
            step('scale', 'layer:resize', {
              mode: 'scale',
              scale: scale * 100,
            }),
          ]),
      ...layers,
      ...(boxes
        ? [
            step('cut', ARTBOARDS_TOOL, {
              boards: boxes.map((box, i) => ({ ...box, name: String(i + 1) })),
            }),
          ]
        : []),
      step('file', 'layer:encode', {
        mode: 'quality',
        format: format === 'svg' ? EXPORT_MIME.png : EXPORT_MIME[format],
        quality: 92,
      }),
    ],
    groups,
  };
}
