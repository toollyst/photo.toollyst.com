import { create } from 'zustand';
import { setPhotoOrigin } from '../../../entities/photo';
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
 * Makes a blank canvas and opens it as a photo. Returns its photo id, or
 * null when it couldn't open (the person is told why).
 */
export async function newCanvas(spec: CanvasSpec): Promise<string | null> {
  const problem = canvasProblem(spec);
  if (problem) throw new Error(problem);
  const { width, height, background } = spec;
  const blob = await blankCanvas(width, height, background);
  const base = (spec.name?.trim() || 'Canvas').replace(/[\\/:*?"<>|]/g, '-');
  const file = new File([blob], `${base} ${width}×${height}.png`, {
    type: 'image/png',
  });
  const [id] = await openPhotoFiles([file]);
  // Made here, so made again: its work keeps no picture of it.
  if (id) {
    setPhotoOrigin(id, {
      kind: 'canvas',
      background: background === 'transparent' ? null : background,
    });
  }
  return id ?? null;
}

/** The New canvas dialog. */
export const useNewCanvasStore = create<{
  open: boolean;
  setOpen: (open: boolean) => void;
}>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));

export const openNewCanvas = () => useNewCanvasStore.getState().setOpen(true);
