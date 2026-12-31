import {
  type Guide,
  placementBounds,
  type Size,
  type Slant,
  type SnapGrid,
  type SnapRect,
  type SnapScene,
  type Unit,
} from '@photo/engine';
import type {
  DocumentLayout,
  PhotoDocument,
  PlacedGuide,
  PlacedSlant,
} from '../document';
import type { Edit } from '../edit';
import { groupChain } from '../read';
import { artboardsOf } from './artboards';
import { type PictureAspect, placedItems } from './layout';
import { slantAngle } from './layout-moved';

/*
 * Guides, the grid, units and resolution (Photoshop's View › Guides, Grid,
 * rulers and Image Size): how the canvas is measured, kept with the
 * document, never drawn into it. Guides are in the canvas's pixels; they
 * move with the picture when the canvas grows (`resizeCanvas`). Each edit
 * one undo.
 */

const layoutOf = (photo: PhotoDocument): DocumentLayout => photo.layout ?? {};
const round = (n: number) => Math.round(n * 1000) / 1000;

/** The document with its layout changed, as an edit. */
export function withLayout<R>(
  photo: PhotoDocument,
  label: string,
  layout: DocumentLayout,
  result: R,
  key?: string,
): Edit<R> | null {
  if (JSON.stringify(layout) === JSON.stringify(layoutOf(photo))) return null;
  return {
    label,
    steps: photo.steps,
    selection: photo.selection,
    layout,
    ...(key ? { key } : {}),
    result,
  };
}

const withSlants = (
  { slants: _old, ...rest }: DocumentLayout,
  slants: PlacedSlant[],
): DocumentLayout => (slants.length ? { ...rest, slants } : rest);

/** A line as the guide it is: level or upright, or on a slant. Its angle in degrees, clockwise from level. */
export function guideOf(
  { x, y }: { x: number; y: number },
  angle: number,
): Guide | Slant {
  const turn = slantAngle((angle * Math.PI) / 180);
  if (turn === 0) return { axis: 'y', at: y };
  if (turn === 90) return { axis: 'x', at: x };
  return { x: round(x), y: round(y), angle: turn };
}

/** Which way a guide of either kind runs, in degrees clockwise from level: upright is 90. */
export const guideAngle = (guide: Guide | Slant): number =>
  'angle' in guide ? guide.angle : guide.axis === 'x' ? 90 : 0;

const withGuides = (photo: PhotoDocument, guides: PlacedGuide[]) => {
  const { guides: _old, ...rest } = layoutOf(photo);
  return guides.length ? { ...rest, guides } : rest;
};

/**
 * Where a guide is said to be: across for one that is nearer to upright,
 * down for one nearer to level, where it crosses the middle of the canvas
 * the other way.
 */
export function guidePlace(
  guide: Guide | Slant,
  { width, height }: Size,
): { axis: 'x' | 'y'; through: { x: number; y: number } } {
  const middle = { x: width / 2, y: height / 2 };
  if ('axis' in guide) {
    const { axis, at } = guide;
    return { axis, through: { ...middle, [axis]: at } };
  }
  const turn = (guide.angle * Math.PI) / 180;
  return Math.abs(guide.angle) > 45
    ? {
        axis: 'x',
        through: {
          x: round(guide.x + (middle.y - guide.y) / Math.tan(turn)),
          y: middle.y,
        },
      }
    : {
        axis: 'y',
        through: {
          x: middle.x,
          y: round(guide.y + (middle.x - guide.x) * Math.tan(turn)),
        },
      };
}

/** Every guide of either kind, the slanted ones after the others. */
export const allGuides = (
  photo: Pick<PhotoDocument, 'layout'>,
): (PlacedGuide | PlacedSlant)[] => [
  ...(photo.layout?.guides ?? []),
  ...(photo.layout?.slants ?? []),
];

/**
 * A guide of either kind made the line through `at` that runs `angle`
 * degrees clockwise from level: moved, turned, or both. Level or upright it
 * is a guide the rulers have, else one on a slant; it is still the same one.
 * One drag of it (`key`) is one undo.
 */
export function setGuide(
  photo: PhotoDocument,
  id: string,
  at: { x: number; y: number },
  angle: number,
  key = 'turn',
): Edit<true> | null {
  const guide = allGuides(photo).find((each) => each.id === id);
  if (!guide || ![at.x, at.y, angle].every(Number.isFinite)) return null;
  const made = guideOf(at, angle);
  const turned =
    slantAngle((angle * Math.PI) / 180) !==
    slantAngle((guideAngle(guide) * Math.PI) / 180);
  const { guides = [], slants = [] } = layoutOf(photo);
  // In its place in the list while it stays of its kind.
  const put = <Kind extends { id: string }>(all: Kind[], to: Kind | null) =>
    all.some((each) => each.id === id)
      ? all.flatMap((each) => (each.id === id ? (to ?? []) : each))
      : to
        ? [...all, to]
        : all;
  const straight = 'axis' in made ? { id, ...made, at: round(made.at) } : null;
  const slanted = 'angle' in made ? { id, ...made } : null;
  return withLayout(
    photo,
    turned ? 'Turn guide' : 'Move guide',
    withSlants(withGuides(photo, put(guides, straight)), put(slants, slanted)),
    true,
    `guide:${key}:${id}`,
  );
}

/** Guides on a slant added; their ids, or null when none can be. */
export function addSlants(
  photo: PhotoDocument,
  given: readonly Slant[],
): Edit<string[]> | null {
  const made = given.flatMap((slant): PlacedSlant[] => {
    if (![slant.x, slant.y, slant.angle].every(Number.isFinite)) return [];
    const line = guideOf(slant, slant.angle);
    return 'angle' in line ? [{ id: crypto.randomUUID(), ...line }] : [];
  });
  if (!made.length) return null;
  const layout = layoutOf(photo);
  return withLayout(
    photo,
    made.length === 1 ? 'New guide' : 'New guides',
    withSlants(layout, [...(layout.slants ?? []), ...made]),
    made.map(({ id }) => id),
  );
}

/** Guides added, those already there skipped; their ids, or null when none is new. */
export function addGuides(
  photo: PhotoDocument,
  given: readonly Guide[],
): Edit<string[]> | null {
  const guides = [...(layoutOf(photo).guides ?? [])];
  const ids: string[] = [];
  for (const guide of given) {
    if (!Number.isFinite(guide.at)) continue;
    const at = round(guide.at);
    if (guides.some((each) => each.axis === guide.axis && each.at === at)) {
      continue;
    }
    const id = crypto.randomUUID();
    guides.push({ id, axis: guide.axis, at });
    ids.push(id);
  }
  if (!ids.length) return null;
  return withLayout(
    photo,
    ids.length === 1 ? 'New guide' : 'New guides',
    withGuides(photo, guides),
    ids,
  );
}

/** A guide dragged to `at`: drags of one guide merge into one undo. */
export function moveGuide(
  photo: PhotoDocument,
  id: string,
  at: number,
): Edit<true> | null {
  const guides = layoutOf(photo).guides ?? [];
  if (!guides.some((each) => each.id === id) || !Number.isFinite(at)) {
    return null;
  }
  return withLayout(
    photo,
    'Move guide',
    withGuides(
      photo,
      guides.map((each) =>
        each.id === id ? { ...each, at: round(at) } : each,
      ),
    ),
    true,
    `guide:${id}`,
  );
}

/** Guides of either kind taken away (all of them when `ids` is null). */
export function removeGuides(
  photo: PhotoDocument,
  ids: readonly string[] | null,
): Edit<true> | null {
  const { guides = [], slants = [] } = layoutOf(photo);
  const stays = ({ id }: { id: string }) => !!ids && !ids.includes(id);
  const [kept, leaning] = [guides.filter(stays), slants.filter(stays)];
  if (kept.length + leaning.length === guides.length + slants.length) {
    return null;
  }
  return withLayout(
    photo,
    ids?.length === 1 ? 'Delete guide' : 'Clear guides',
    withSlants(withGuides(photo, kept), leaning),
    true,
  );
}

/** Where the rulers count from, in the canvas's pixels; null goes back to its top left. One drag is one undo. */
export function setRulerZero(
  photo: PhotoDocument,
  zero: { x: number; y: number } | null,
): Edit<true> | null {
  const { zero: _old, ...rest } = layoutOf(photo);
  const at = zero && { x: round(zero.x), y: round(zero.y) };
  return withLayout(
    photo,
    'Zero of the rulers',
    at && (at.x || at.y) ? { ...rest, zero: at } : rest,
    true,
    'ruler-zero',
  );
}

/** Where columns or rows begin and end along a side: Photoshop's New Guide Layout. */
function divisions(
  start: number,
  length: number,
  count: number,
  gutter: number,
): number[] {
  const n = Math.max(1, Math.round(count));
  const each = (length - gutter * (n - 1)) / n;
  if (!(each > 0)) return [start, start + length];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const from = start + i * (each + gutter);
    out.push(from, from + each);
  }
  return out;
}

export type GuideLayout = {
  /** Columns across and rows down (none when 0 or left out). */
  columns?: number;
  rows?: number;
  /** Room between columns and between rows, in pixels. */
  gutter?: number;
  /** Margins inside the canvas (or `within`), in pixels. */
  margin?: { top?: number; right?: number; bottom?: number; left?: number };
  /** The box to lay out in pixels; the canvas when left out. */
  within?: SnapRect;
  /** The guides there were taken away first. */
  clear?: boolean;
};

/**
 * Photoshop's New Guide Layout: guides at the margins and at each
 * column's and row's edges, with gutters between. `canvas` is the size of
 * the picture the layers draw on. The new guides' ids.
 */
export function layoutGuides(
  photo: PhotoDocument,
  canvas: Size,
  layout: GuideLayout,
): Edit<string[]> | null {
  const area = layout.within ?? {
    x: 0,
    y: 0,
    width: canvas.width,
    height: canvas.height,
  };
  const margin = {
    top: layout.margin?.top ?? 0,
    right: layout.margin?.right ?? 0,
    bottom: layout.margin?.bottom ?? 0,
    left: layout.margin?.left ?? 0,
  };
  const inner = {
    x: area.x + margin.left,
    y: area.y + margin.top,
    width: area.width - margin.left - margin.right,
    height: area.height - margin.top - margin.bottom,
  };
  if (!(inner.width > 0 && inner.height > 0)) return null;
  const gutter = Math.max(0, layout.gutter ?? 0);
  const hasMargin = Object.values(margin).some((value) => value !== 0);
  const xs = layout.columns
    ? divisions(inner.x, inner.width, layout.columns, gutter)
    : hasMargin
      ? [inner.x, inner.x + inner.width]
      : [];
  const ys = layout.rows
    ? divisions(inner.y, inner.height, layout.rows, gutter)
    : hasMargin
      ? [inner.y, inner.y + inner.height]
      : [];
  const from = layout.clear
    ? { ...photo, layout: withGuides(photo, []) }
    : photo;
  const made = addGuides(from, [
    ...xs.map((at): Guide => ({ axis: 'x', at })),
    ...ys.map((at): Guide => ({ axis: 'y', at })),
  ]);
  if (!made) return null;
  return { ...made, label: 'New guide layout' };
}

/** The boxes of layers as drawn, in the canvas's pixels (`canvas` its size). */
export function layerBounds(
  photo: PhotoDocument,
  canvas: Size,
  ids: readonly string[] | null = null,
  pictureAspect?: PictureAspect,
): { id: string; box: SnapRect }[] {
  return placedItems(photo, canvas, pictureAspect)
    .filter(
      ({ step }) =>
        !ids ||
        ids.includes(step.id) ||
        (step.groupId && ids.includes(step.groupId)),
    )
    .map(({ step, box }) => {
      const bounds = placementBounds(box, canvas);
      return {
        id: step.id,
        box: {
          x: bounds.x * canvas.width,
          y: bounds.y * canvas.height,
          width: bounds.width * canvas.width,
          height: bounds.height * canvas.height,
        },
      };
    });
}

/** Photoshop's New Guides From Shape: guides at the edges of layers (by id, or on a layer). */
export function guidesFromLayers(
  photo: PhotoDocument,
  canvas: Size,
  ids: readonly string[],
): Edit<string[]> | null {
  const guides = layerBounds(photo, canvas, ids).flatMap(({ box }): Guide[] => [
    { axis: 'x', at: box.x },
    { axis: 'x', at: box.x + box.width },
    { axis: 'y', at: box.y },
    { axis: 'y', at: box.y + box.height },
  ]);
  const made = addGuides(photo, guides);
  return made && { ...made, label: 'New guides from shape' };
}

/** The grid set (every `every` pixels, cut in `subdivisions`), shown or not; null takes it away. */
export function setGrid(
  photo: PhotoDocument,
  grid: (SnapGrid & { visible?: boolean }) | null,
): Edit<true> | null {
  const { grid: _old, ...rest } = layoutOf(photo);
  if (grid && !(grid.every > 0)) return null;
  return withLayout(
    photo,
    'Grid',
    grid
      ? {
          ...rest,
          grid: {
            every: round(grid.every),
            subdivisions: Math.max(1, Math.round(grid.subdivisions || 1)),
            visible: grid.visible !== false,
          },
        }
      : rest,
    true,
  );
}

/**
 * The rest of how a document is measured: snapping on or off, the units
 * it is measured in, and its resolution (pixels an inch; Image Size
 * without resampling). Null leaves one as it is.
 */
export function setMeasure(
  photo: PhotoDocument,
  change: {
    snap?: boolean | null;
    units?: Unit | null;
    ppi?: number | null;
    /** The bleed, the canvas's pixels each side; 0 none. */
    bleed?: number | null;
  },
): Edit<true> | null {
  const layout = { ...layoutOf(photo) };
  if (change.snap === true) delete layout.snap;
  if (change.snap === false) layout.snap = false;
  if (change.units === 'px') delete layout.units;
  else if (change.units) layout.units = change.units;
  if (change.ppi !== undefined && change.ppi !== null) {
    if (!(change.ppi > 0)) return null;
    layout.ppi = round(change.ppi);
  }
  if (change.bleed !== undefined && change.bleed !== null) {
    if (!(change.bleed >= 0)) return null;
    if (change.bleed) layout.bleed = round(change.bleed);
    else delete layout.bleed;
  }
  return withLayout(photo, 'Document settings', layout, true);
}

/**
 * What a box being moved lands on, in the canvas's pixels: the guides,
 * the artboards, the canvas, the grid when shown, and the other layers
 * (those not in `moving`). Null when snapping is off.
 */
export function snapSceneOf(
  photo: PhotoDocument,
  canvas: Size,
  moving: readonly string[] = [],
  pictureAspect?: PictureAspect,
): SnapScene | null {
  const layout = layoutOf(photo);
  if (layout.snap === false) return null;
  const going = new Set(moving);
  const onGoing = new Set(
    photo.steps.flatMap((step) =>
      step.groupId &&
      groupChain(photo.groups, step.groupId).some((id) => going.has(id))
        ? [step.id]
        : [],
    ),
  );
  const objects = layerBounds(photo, canvas, null, pictureAspect)
    .filter(({ id }) => !going.has(id) && !onGoing.has(id))
    .map(({ box }) => box);
  return {
    canvas,
    guides: layout.guides ?? [],
    ...(layout.slants ? { slants: layout.slants } : {}),
    artboards: artboardsOf(photo)?.boards ?? [],
    objects,
    grid: layout.grid?.visible ? { ...layout.grid, from: layout.zero } : null,
  };
}
