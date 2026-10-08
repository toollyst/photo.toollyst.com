import { artboardGrid, setArtboards } from '@photo/engine-director';
import { create } from 'zustand';
import { usePhotoStore } from '../../../entities/photo';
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

export type CanvasSizeGroup = {
  id: 'social' | 'print' | 'screen';
  title: string;
  sizes: CanvasSize[];
};

/** Sizes people start from: social posts, print at 300 dpi, screens. */
export const CANVAS_SIZES: CanvasSizeGroup[] = [
  {
    id: 'social',
    title: msg('Social'),
    sizes: [
      {
        id: 'instagram-post',
        label: msg('Instagram post'),
        width: 1080,
        height: 1080,
      },
      {
        id: 'instagram-portrait',
        label: msg('Instagram portrait'),
        width: 1080,
        height: 1350,
      },
      { id: 'story', label: msg('Story / Reels'), width: 1080, height: 1920 },
      {
        id: 'youtube-thumbnail',
        label: msg('YouTube thumbnail'),
        width: 1280,
        height: 720,
      },
      { id: 'x-post', label: msg('X post'), width: 1600, height: 900 },
      {
        id: 'facebook-post',
        label: msg('Facebook post'),
        width: 1200,
        height: 630,
      },
    ],
  },
  {
    id: 'print',
    title: msg('Print · 300 dpi'),
    sizes: [
      { id: 'a4', label: 'A4', width: 2480, height: 3508 },
      { id: 'a5', label: 'A5', width: 1748, height: 2480 },
      { id: 'letter', label: msg('US Letter'), width: 2550, height: 3300 },
      {
        id: 'postcard',
        label: msg('Postcard 6×4 in'),
        width: 1800,
        height: 1200,
      },
      {
        id: 'business-card',
        label: msg('Business card'),
        width: 1050,
        height: 600,
      },
    ],
  },
  {
    id: 'screen',
    title: msg('Screen'),
    sizes: [
      { id: 'full-hd', label: 'Full HD', width: 1920, height: 1080 },
      { id: 'hd', label: 'HD', width: 1280, height: 720 },
      { id: '4k', label: '4K', width: 3840, height: 2160 },
      { id: 'phone', label: msg('Phone wallpaper'), width: 1170, height: 2532 },
    ],
  },
];

/** The longest side a canvas may have, in pixels. */
export const MAX_CANVAS_SIDE = 8192;

/** A color as #rrggbb, or none (transparent). */
export type CanvasBackground = string | 'transparent';

export type CanvasSpec = {
  width: number;
  height: number;
  background: CanvasBackground;
  /** The file name, without extension; "Canvas" when not given. */
  name?: string;
  /**
   * Pages of `width` × `height` (artboards), side by side `gap` pixels
   * apart, wrapping to rows on a canvas too wide: a carousel, a card's
   * two sides. One, or left out, is a plain canvas.
   */
  pages?: number;
  gap?: number;
};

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

/**
 * Makes a blank canvas and opens it as a photo, with its pages as
 * artboards when it has more than one. Returns its photo id, or null when
 * it couldn't open (the person is told why).
 */
export async function newCanvas(spec: CanvasSpec): Promise<string | null> {
  const page = canvasProblem(spec);
  if (page) throw new Error(page);
  const grid =
    (spec.pages ?? 1) > 1
      ? artboardGrid(
          { width: spec.width, height: spec.height },
          spec.pages ?? 1,
          spec.gap,
          MAX_CANVAS_SIDE,
        )
      : null;
  const { width, height } = grid?.size ?? spec;
  const problem = canvasProblem({ width, height });
  if (problem) throw new Error(problem);
  const { background } = spec;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(translate('This device can’t draw a canvas.'));
  if (background !== 'transparent') {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const base = (spec.name?.trim() || 'Canvas').replace(/[\\/:*?"<>|]/g, '-');
  const file = new File([blob], `${base} ${width}×${height}.png`, {
    type: 'image/png',
  });
  const [id] = await openPhotoFiles([file]);
  if (id && grid) {
    usePhotoStore
      .getState()
      .edit(id, (photo) => setArtboards(photo, grid.boards));
  }
  return id ?? null;
}

/** The New canvas dialog. */
export const useNewCanvasStore = create<{
  open: boolean;
  setOpen: (open: boolean) => void;
}>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));

export const openNewCanvas = () => useNewCanvasStore.getState().setOpen(true);
