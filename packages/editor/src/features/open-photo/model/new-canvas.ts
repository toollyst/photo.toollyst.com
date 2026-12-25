import { ARTBOARD_GAP, artboardGrid, setArtboards } from '@photo/doc';
import { MAX_CANVAS } from '@photo/engine';
import { create } from 'zustand';
import { setPhotoOrigin, usePhotoStore } from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';

import { openPhotoFiles } from './open-photos';

// A blank canvas to compose on: a photo of one color (or none) at a size
// chosen from presets or typed. It opens like any photo, so everything a
// photo gets (layers, tools, export) a canvas gets too.

export type CanvasSize = {
  id: string;
  label: string;
  width: number;
  height: number;
};

/**
 * The sizes the studio's New canvas offers (design 02), and Custom: posts
 * and stories, a square, print at 300 dpi, a screen. `dpi` when it is for
 * print.
 */
export const CANVAS_PRESETS: (CanvasSize & { dpi?: number })[] = [
  {
    id: 'instagram-post',
    label: msg('Instagram post'),
    width: 1080,
    height: 1350,
  },
  {
    id: 'instagram-story',
    label: msg('Instagram story'),
    width: 1080,
    height: 1920,
  },
  { id: 'square', label: msg('Square'), width: 1080, height: 1080 },
  { id: 'a4', label: msg('A4 print'), width: 2480, height: 3508, dpi: 300 },
  { id: 'screen', label: msg('Screen'), width: 1920, height: 1080 },
];

/** The longest side a canvas may have, in pixels: the engine's, as Canvas size takes it. */
export const MAX_CANVAS_SIDE = MAX_CANVAS;

/** A color as #rrggbb, or none (transparent). */
export type CanvasBackground = string | 'transparent';

export type CanvasSpec = {
  width: number;
  height: number;
  background: CanvasBackground;
  /** The file name, without extension; "Canvas" and its size when not given. */
  name?: string;
  /**
   * Pages of `width` × `height` (artboards), side by side `gap` pixels
   * apart (`ARTBOARD_GAP` when left out), wrapping to rows on a canvas too
   * wide: a carousel, a card's two sides. One, or left out, is a plain
   * canvas.
   */
  pages?: number;
  gap?: number;
};

/**
 * The canvas a spec makes and its pages, when it has more than one: the
 * pages laid out as `artboardGrid` lays them, rows when too wide.
 */
export function canvasLayout(spec: CanvasSpec) {
  const pages = spec.pages ?? 1;
  if (pages <= 1) return { width: spec.width, height: spec.height, boards: [] };
  const grid = artboardGrid(
    { width: spec.width, height: spec.height },
    pages,
    spec.gap ?? ARTBOARD_GAP,
    MAX_CANVAS_SIDE,
  );
  return { ...grid.size, boards: grid.boards };
}

/** Why a canvas can't be made at that size, or null. */
export function canvasProblem({
  width,
  height,
}: Pick<CanvasSpec, 'width' | 'height'>) {
  for (const [problem, value] of [
    [msg('The width must be a whole number of pixels from 1 to {max}.'), width],
    [
      msg('The height must be a whole number of pixels from 1 to {max}.'),
      height,
    ],
  ] as const) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_CANVAS_SIDE) {
      return translate(problem, { max: MAX_CANVAS_SIDE });
    }
  }
  return null;
}

/** A blank canvas's picture: one color, or clear. */
export async function blankCanvas(
  width: number,
  height: number,
  background: CanvasBackground,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(translate('This device can’t draw a canvas.'));
  if (background !== 'transparent') {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  return canvas.convertToBlob({ type: 'image/png' });
}

/**
 * Makes a blank canvas and opens it as a photo, with its pages as
 * artboards when it has more than one. Returns its photo id, or null when
 * it couldn't open (the person is told why).
 */
export async function newCanvas(spec: CanvasSpec): Promise<string | null> {
  const page = canvasProblem(spec);
  if (page) throw new Error(page);
  const { width, height, boards } = canvasLayout(spec);
  const problem = canvasProblem({ width, height });
  if (problem) throw new Error(problem);
  const { background } = spec;
  const blob = await blankCanvas(width, height, background);
  // Named as asked (its files are named after it), else by its size.
  const base = (spec.name?.trim() || `Canvas ${width}×${height}`).replace(
    /[\\/:*?"<>|]/g,
    '-',
  );
  const file = new File([blob], `${base}.png`, {
    type: 'image/png',
  });
  const [id] = await openPhotoFiles([file]);
  // Made here, so made again: its work keeps no picture of it.
  if (id) {
    setPhotoOrigin(id, {
      kind: 'canvas',
      background: background === 'transparent' ? null : background,
    });
    if (boards.length) {
      // Its pages are the canvas asked for, not something done to it.
      usePhotoStore
        .getState()
        .openWith(id, (photo) => setArtboards(photo, boards));
    }
  }
  return id ?? null;
}

/** The New canvas dialog. */
export const useNewCanvasStore = create<{
  open: boolean;
  setOpen: (open: boolean) => void;
}>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));

export const openNewCanvas = () => useNewCanvasStore.getState().setOpen(true);
