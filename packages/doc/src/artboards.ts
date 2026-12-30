// Artboards (Illustrator's): the pages of a design on one canvas, each a
// named rectangle in pixels that saves as an image, a PDF page or an SVG
// file of its own. They are an export setting (`layer:artboards`, the
// engine's `artboards` output layer), not a layer; a new page beside the
// others grows the canvas (`layer:canvas`, Canvas size) and keeps what is
// on it in place (`reframeSteps`).

import {
  ANCHOR_OPTIONS,
  type Artboard,
  anchorShare,
  getLayerSpec,
  MAX_ARTBOARDS,
  MAX_CANVAS,
  normalizeValue,
  type Size,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { reframeComps } from './comps';
import type {
  DocumentLayout,
  LayerComp,
  PhotoDocument,
  Step,
} from './document';
import { type Edit, toolStep } from './edit';
import { isStepOn, zoneSpans } from './read';
import { reframeSelections, reframeSteps } from './reframe';

/** The artboards' step: an export setting holding the pages. */
export const ARTBOARDS_TOOL = 'layer:artboards';

/** Canvas size: the canvas grown (or cut) around the picture, at an anchor. */
export const CANVAS_TOOL = 'layer:canvas';

/** Room between pages side by side, in pixels, when none is given. */
export const ARTBOARD_GAP = 100;

/** Where the picture stays as the canvas changes: one of `ANCHOR_OPTIONS`. */
export type CanvasAnchor = (typeof ANCHOR_OPTIONS)[number]['value'];

const isAnchor = (value: string): value is CanvasAnchor =>
  ANCHOR_OPTIONS.some((option) => option.value === value);

/** The artboards' step that counts (the last one on) and its pages; null when there are none. */
export function artboardsOf(
  photo: PhotoDocument,
): { step: Step; boards: Artboard[] } | null {
  const tool = getTool(ARTBOARDS_TOOL);
  if (!tool) return null;
  for (let i = photo.steps.length - 1; i >= 0; i--) {
    const step = photo.steps[i];
    if (step.toolId !== ARTBOARDS_TOOL || !isStepOn(photo, step)) continue;
    const boards = valuesOf(tool, step).boards as Artboard[];
    return boards.length ? { step, boards } : null;
  }
  return null;
}

/** Pages as the prop keeps them: whole pixels, names, at most `MAX_ARTBOARDS`. */
function cleanBoards(boards: readonly Artboard[]): Artboard[] {
  const spec = getLayerSpec('artboards')?.props.boards;
  return spec ? (normalizeValue(spec, boards) as Artboard[]) : [...boards];
}

/** A name no page has yet: "Artboard 3". */
export function freeArtboardName(boards: readonly Artboard[]): string {
  const taken = new Set(boards.map((board) => board.name));
  let number = boards.length + 1;
  while (taken.has(`Artboard ${number}`)) number += 1;
  return `Artboard ${number}`;
}

/**
 * Sets the photo's pages: on the artboards step that counts, or a new one
 * after the export settings. None removes it, and the picture saves whole
 * again. Null when nothing changes.
 */
export function setArtboards(
  photo: PhotoDocument,
  boards: readonly Artboard[],
): Edit | null {
  const clean = cleanBoards(boards);
  const tool = getTool(ARTBOARDS_TOOL);
  if (!tool) return null;
  const current = artboardsOf(photo);
  const step =
    current?.step ??
    [...photo.steps].reverse().find((each) => each.toolId === ARTBOARDS_TOOL);
  if (step) {
    const before = valuesOf(tool, step).boards;
    if (JSON.stringify(before) === JSON.stringify(clean) && step.enabled) {
      return null;
    }
    return {
      label: clean.length ? 'Artboards' : 'Remove artboards',
      steps: clean.length
        ? photo.steps.map((each) =>
            each.id === step.id
              ? {
                  ...each,
                  enabled: true,
                  values: { ...each.values, boards: clean },
                }
              : each,
          )
        : photo.steps.filter((each) => each.id !== step.id),
      selection: photo.selection,
      result: undefined,
    };
  }
  if (!clean.length) return null;
  return {
    label: 'Artboards',
    steps: [...photo.steps, toolStep(tool, { boards: clean }, [])],
    selection: photo.selection,
    result: undefined,
  };
}

/** The last canvas step, when it is a Canvas size that is on: the canvas is then its size. */
function lastCanvasStep(photo: PhotoDocument): Step | undefined {
  const [, end] = zoneSpans(photo).canvas;
  const last = photo.steps[end - 1];
  return last?.toolId === CANVAS_TOOL && isStepOn(photo, last)
    ? last
    : undefined;
}

/**
 * The size of the picture the layers draw on: a Canvas size's when that
 * is the last canvas step (known before anything is drawn), else `frame`
 * (the picture as last drawn).
 */
export function canvasSize(photo: PhotoDocument, frame: Size): Size {
  const step = lastCanvasStep(photo);
  const tool = getTool(CANVAS_TOOL);
  if (!step || !tool) return frame;
  const values = valuesOf(tool, step);
  return { width: Number(values.width), height: Number(values.height) };
}

/**
 * The steps with the canvas `to` pixels big, from `from` (what the layers
 * drew on), the picture at `anchor`: the last canvas step when it is a
 * Canvas size (of that `color`, when one is given), else a new one after the canvas steps, `color` (white when none) in the
 * new space. The layers keep their pixels and the artboards move with the
 * picture; `at` is where the old canvas's top left lands.
 */
function canvasChange(
  photo: PhotoDocument,
  from: Size,
  to: Size,
  anchor: CanvasAnchor,
  color: string | undefined,
): { steps: Step[]; comps?: LayerComp[]; at: { x: number; y: number } } | null {
  const tool = getTool(CANVAS_TOOL);
  if (!tool) return null;
  const share = anchorShare(anchor);
  const at = {
    x: Math.round((to.width - from.width) * share.x),
    y: Math.round((to.height - from.height) * share.y),
  };
  const how = { from, to, at };
  let steps = reframeSteps(photo, how);
  const comps = reframeComps(photo, (now) => reframeSteps(now, how));
  const last = lastCanvasStep(photo);
  const kept = last ? valuesOf(tool, last) : null;
  if (last && kept && (color === undefined || kept.color === color)) {
    // The step's own anchor stays: the picture lands `at` further along.
    const own = anchorShare(String(kept.anchor));
    steps = steps.map((step) =>
      step.id === last.id
        ? {
            ...step,
            values: {
              ...step.values,
              ...to,
              shiftX:
                Number(kept.shiftX) + at.x - (to.width - from.width) * own.x,
              shiftY:
                Number(kept.shiftY) + at.y - (to.height - from.height) * own.y,
            },
          }
        : step,
    );
  } else {
    const [, end] = zoneSpans(photo).canvas;
    const added = toolStep(
      tool,
      { ...to, anchor, color: color ?? '#ffffff' },
      [],
    );
    steps = [...steps.slice(0, end), added, ...steps.slice(end)];
  }
  const boards = artboardsOf(photo)?.boards;
  if (boards && (at.x || at.y)) {
    const moved = setArtboards(
      { ...photo, steps },
      boards.map((board) => ({
        ...board,
        x: board.x + at.x,
        y: board.y + at.y,
      })),
    );
    if (moved) steps = moved.steps;
  }
  return { steps, at, ...(comps ? { comps } : {}) };
}

/**
 * The canvas grown to `to` (never cut) from `frame`, its picture kept at
 * the top left, and the layers kept in place on it (see `canvasChange`).
 * The steps, and the comps kept in place too; null when the canvas is big
 * enough.
 */
export function growCanvas(
  photo: PhotoDocument,
  frame: Size,
  to: Size,
  color?: string,
): Pick<PhotoDocument, 'steps' | 'comps'> | null {
  const from = canvasSize(photo, frame);
  const size = {
    width: Math.max(from.width, Math.round(to.width)),
    height: Math.max(from.height, Math.round(to.height)),
  };
  if (size.width === from.width && size.height === from.height) return null;
  const change = canvasChange(photo, from, size, 'top-left', color);
  if (!change) return null;
  const { steps, comps } = change;
  return { steps, ...(comps ? { comps } : {}) };
}

/**
 * A canvas's new size, and `asked`, the size asked for, when it is larger
 * than a canvas holds yet (MAX_CANVAS a side, until the engine draws in
 * tiles) and the canvas was made as large as one does: the caller says so.
 */
export type CanvasSize = Size & { asked?: Size };

/**
 * Canvas size (Photoshop's): the canvas made `width` × `height` pixels
 * without scaling the picture, which stays at `anchor` (the middle when
 * left out); the new space takes `color` ("transparent" leaves it clear).
 * What is on the canvas keeps its pixels, and the artboards and the
 * selected area move with the picture. `frame` is the picture the layers
 * draw on, as last drawn. The result is the canvas's size; null when it
 * already is that size or the anchor is none of `ANCHOR_OPTIONS`. Past
 * MAX_CANVAS a side the canvas is MAX_CANVAS, and the result's `asked`
 * says what was asked.
 */
export function resizeCanvas(
  photo: PhotoDocument,
  frame: Size,
  {
    width,
    height,
    anchor = 'center',
    color,
  }: { width: number; height: number; anchor?: string; color?: string },
): Edit<CanvasSize> | null {
  if (!isAnchor(anchor)) return null;
  const from = canvasSize(photo, frame);
  const whole = (n: number) => Math.max(1, Math.round(n));
  const asked = { width: whole(width), height: whole(height) };
  const side = (n: number) => Math.min(MAX_CANVAS, n);
  const to = { width: side(asked.width), height: side(asked.height) };
  if (to.width === from.width && to.height === from.height) return null;
  const change = canvasChange(photo, from, to, anchor, color);
  if (!change) return null;
  return {
    label: 'Canvas size',
    steps: change.steps,
    selection: photo.selection,
    ...(change.comps ? { comps: change.comps } : {}),
    ...reframeSelections(photo, { from, to, at: change.at }),
    ...(photo.layout?.guides?.length ||
    photo.layout?.perspective ||
    photo.layout?.counts?.length ||
    photo.layout?.slices?.length
      ? { layout: shiftedLayout(photo.layout ?? {}, change.at) }
      : {}),
    result:
      to.width === asked.width && to.height === asked.height
        ? to
        : { ...to, asked },
  };
}

/** Guides, the perspective grid, the counts and the slices' boxes moved with the picture, `by` pixels. */
function shiftedLayout(
  layout: DocumentLayout,
  by: { x: number; y: number },
): DocumentLayout {
  const { guides, perspective, counts, slices } = layout;
  const move = <P extends { x: number; y: number }>(point: P): P => ({
    ...point,
    x: point.x + by.x,
    y: point.y + by.y,
  });
  return {
    ...layout,
    ...(guides?.length
      ? {
          guides: guides.map((guide) => ({
            ...guide,
            at: guide.at + (guide.axis === 'x' ? by.x : by.y),
          })),
        }
      : {}),
    ...(slices?.length
      ? {
          slices: slices.map((slice) =>
            slice.box ? { ...slice, box: move(slice.box) } : slice,
          ),
        }
      : {}),
    ...(counts?.length
      ? {
          counts: counts.map((group) => ({
            ...group,
            points: group.points.map(move),
          })),
        }
      : {}),
    ...(perspective
      ? {
          perspective: {
            ...perspective,
            left: move(perspective.left),
            origin: move(perspective.origin),
            ...(perspective.right ? { right: move(perspective.right) } : {}),
            ...(perspective.vertical
              ? { vertical: move(perspective.vertical) }
              : {}),
          },
        }
      : {}),
  };
}

/** How much wider and taller the canvas becomes, its picture scaled with it. */
type Scale = { x: number; y: number };

/** The steps with every page scaled with the picture, its edges on whole pixels. */
export function scaledArtboards(steps: Step[], by: Scale): Step[] {
  const tool = getTool(ARTBOARDS_TOOL);
  if (!tool) return steps;
  return steps.map((step) => {
    if (step.toolId !== ARTBOARDS_TOOL) return step;
    const boards = (valuesOf(tool, step).boards as Artboard[]).map((board) => {
      const x = Math.round(board.x * by.x);
      const y = Math.round(board.y * by.y);
      return {
        ...board,
        x,
        y,
        width: Math.max(1, Math.round((board.x + board.width) * by.x) - x),
        height: Math.max(1, Math.round((board.y + board.height) * by.y) - y),
      };
    });
    return { ...step, values: { ...step.values, boards: cleanBoards(boards) } };
  });
}

/**
 * What the layout holds in the canvas's pixels scaled with the picture:
 * guides, the slices' boxes, the counts, the perspective grid and the
 * bleed. The grid's spacing is a measure of its own and stays.
 */
export function scaledLayout(
  layout: DocumentLayout,
  by: Scale,
): DocumentLayout {
  const { guides, perspective, counts, slices, bleed } = layout;
  // One length for both ways: the ratio, or its middle when let go.
  const both = by.x === by.y ? by.x : Math.sqrt(by.x * by.y);
  const scale = <P extends { x: number; y: number }>(point: P): P => ({
    ...point,
    x: tidy(point.x * by.x),
    y: tidy(point.y * by.y),
  });
  return {
    ...layout,
    ...(guides?.length
      ? {
          guides: guides.map((guide) => ({
            ...guide,
            at: tidy(guide.at * by[guide.axis]),
          })),
        }
      : {}),
    ...(slices?.length
      ? {
          slices: slices.map((slice) =>
            slice.box
              ? {
                  ...slice,
                  box: {
                    ...scale(slice.box),
                    width: tidy(slice.box.width * by.x),
                    height: tidy(slice.box.height * by.y),
                  },
                }
              : slice,
          ),
        }
      : {}),
    ...(counts?.length
      ? {
          counts: counts.map((group) => ({
            ...group,
            points: group.points.map(scale),
          })),
        }
      : {}),
    ...(bleed ? { bleed: tidy(bleed * both) } : {}),
    ...(perspective
      ? {
          perspective: {
            ...perspective,
            left: scale(perspective.left),
            origin: scale(perspective.origin),
            ...(perspective.right ? { right: scale(perspective.right) } : {}),
            ...(perspective.vertical
              ? { vertical: scale(perspective.vertical) }
              : {}),
            cell: tidy(perspective.cell * both),
          },
        }
      : {}),
  };
}

/** A pixel place to a thousandth, as guides are kept. */
const tidy = (n: number) => Math.round(n * 1000) / 1000;

/** Where a page of `size` goes after the others: to the right, or in a new row when too wide. */
function nextPlace(
  boards: readonly Artboard[],
  size: Size,
  gap: number,
): { x: number; y: number } | null {
  const last = boards[boards.length - 1];
  // The right of the last page's row: once a row is full, the pages go on
  // in the row under it, not each in a row of its own.
  const row = boards.filter(
    (board) =>
      board.y < last.y + last.height && board.y + board.height > last.y,
  );
  const right = Math.max(...row.map((board) => board.x + board.width));
  const x = right + gap;
  if (x + size.width <= MAX_CANVAS) return { x, y: last.y };
  const bottom = Math.max(...boards.map((board) => board.y + board.height));
  const y = bottom + gap;
  return y + size.height <= MAX_CANVAS ? { x: 0, y } : null;
}

/**
 * Adds a page beside the others (Illustrator's new artboard): `width` ×
 * `height` (the last page's size when left out), `gap` pixels to the right
 * of them, or under them when the canvas would grow too wide. Without
 * pages yet, the canvas as it is becomes the first. The canvas grows to
 * hold it, its new space `background`, and what is on it stays where it
 * is. `frame` is the picture the layers draw on, as last drawn. The result
 * is the new page; null when it can't fit.
 */
export function addArtboard(
  photo: PhotoDocument,
  frame: Size,
  {
    name,
    width,
    height,
    gap = ARTBOARD_GAP,
    background,
  }: {
    name?: string;
    width?: number;
    height?: number;
    gap?: number;
    background?: string;
  } = {},
): Edit<Artboard> | null {
  const canvas = canvasSize(photo, frame);
  const boards = artboardsOf(photo)?.boards ?? [
    { name: freeArtboardName([]), x: 0, y: 0, ...canvas },
  ];
  if (boards.length >= MAX_ARTBOARDS) return null;
  const last = boards[boards.length - 1];
  const size = {
    width: Math.round(width ?? last.width),
    height: Math.round(height ?? last.height),
  };
  const place = nextPlace(boards, size, Math.max(0, Math.round(gap)));
  if (!place || size.width < 1 || size.height < 1) return null;
  const board: Artboard = {
    name: name?.trim() || freeArtboardName(boards),
    ...place,
    ...size,
  };
  const grown =
    growCanvas(
      photo,
      frame,
      { width: board.x + board.width, height: board.y + board.height },
      background,
    ) ?? photo;
  const edit = setArtboards({ ...photo, ...grown }, [...boards, board]);
  if (!edit) return null;
  return {
    ...edit,
    ...(grown.comps ? { comps: grown.comps } : {}),
    label: 'Add artboard',
    result: board,
  };
}

/** The page named `which`, or at that place (from 0); −1 when there is none. */
export function artboardIndex(
  boards: readonly Artboard[],
  which: string | number,
): number {
  if (typeof which === 'number') {
    return Number.isInteger(which) && which >= 0 && which < boards.length
      ? which
      : -1;
  }
  return boards.findIndex((board) => board.name === which);
}

/** Removes a page; the canvas stays as it is. The result is the page removed. */
export function removeArtboard(
  photo: PhotoDocument,
  which: string | number,
): Edit<Artboard> | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const index = artboardIndex(boards, which);
  if (index < 0) return null;
  const edit = setArtboards(
    photo,
    boards.filter((_, i) => i !== index),
  );
  return edit && { ...edit, label: 'Remove artboard', result: boards[index] };
}

/**
 * Renames, moves or resizes a page (pixels of the canvas). The result is
 * the page as it is after.
 */
export function editArtboard(
  photo: PhotoDocument,
  which: string | number,
  change: Partial<Artboard>,
): Edit<Artboard> | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const index = artboardIndex(boards, which);
  if (index < 0) return null;
  const next = cleanBoards(
    boards.map((board, i) => (i === index ? { ...board, ...change } : board)),
  );
  const edit = setArtboards(photo, next);
  return edit && { ...edit, label: 'Change artboard', result: next[index] };
}

/**
 * `count` pages of `page` size in a row, `gap` apart, wrapping to rows
 * under them when the row would be wider than `maxSide`: the canvas they
 * need and the pages, named "Artboard 1" on. An N-page document in one go
 * (a carousel, a card's two sides).
 */
export function artboardGrid(
  page: Size,
  count: number,
  gap = ARTBOARD_GAP,
  maxSide = MAX_CANVAS,
): { size: Size; boards: Artboard[] } {
  const columns = Math.max(
    1,
    Math.min(count, Math.floor((maxSide + gap) / (page.width + gap))),
  );
  const boards = Array.from({ length: count }, (_, index) => ({
    name: `Artboard ${index + 1}`,
    x: (index % columns) * (page.width + gap),
    y: Math.floor(index / columns) * (page.height + gap),
    width: page.width,
    height: page.height,
  }));
  const rows = Math.ceil(count / columns);
  return {
    size: {
      width: columns * page.width + (columns - 1) * gap,
      height: rows * page.height + (rows - 1) * gap,
    },
    boards,
  };
}

/**
 * The page a box (pixels of the canvas) is on: the one it covers most of;
 * −1 when it is on none.
 */
export function artboardAt(
  boards: readonly Artboard[],
  box: { x: number; y: number; width: number; height: number },
): number {
  let best = -1;
  let most = 0;
  boards.forEach((board, index) => {
    const width =
      Math.min(box.x + box.width, board.x + board.width) -
      Math.max(box.x, board.x);
    const height =
      Math.min(box.y + box.height, board.y + board.height) -
      Math.max(box.y, board.y);
    const area = Math.max(0, width) * Math.max(0, height);
    if (area > most) {
      most = area;
      best = index;
    }
  });
  return best;
}
