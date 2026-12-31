import type { Page } from '@playwright/test';

import { addLayer, call, newCanvas, start } from '../engine/agent';
import { settle, ui } from '../fixtures';

/* Things to line up on a canvas of 1000 × 600, and what shows of each: for the specs of the mouse and of a finger. */

export const CANVAS = { width: 1000, height: 600 };

export type Shape = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  skewX?: number;
  shape?: string;
};

/** A canvas with a rectangle for each, one layer each; their ids. */
export async function shapes(page: Page, list: readonly Shape[], path = '/') {
  await start(page, path);
  await newCanvas(page, CANVAS.width, CANVAS.height, '#ffffff', 'Row');
  const ids: string[] = [];
  const colors = ['#e4572e', '#29335c', '#f3a712', '#669bbc'];
  for (const [index, { shape = 'rect', ...at }] of list.entries()) {
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape,
      fill: colors[index % colors.length],
      placement: { rotation: 0, ...at },
    });
    ids.push(String(stepId));
    // Slanted by its own tool, as an agent does it.
    if (at.skewX) {
      await call(page, 'reshape', {
        photoId: null,
        ids: [stepId],
        flip: null,
        skew: [at.skewX, 0],
        corners: null,
        warp: null,
      });
    }
  }
  await settle(page);
  return ids;
}

type Placed = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  skewX?: number;
};

/** What shows of the rectangle `id`, in the canvas's pixels: its corners as they are drawn. */
export async function shownOf(page: Page, id: string) {
  const photo = await call(page, 'get_photo', { photoId: null, detail: id });
  const step = JSON.stringify(photo).match(/"placement":(\{[^}]*\})/);
  if (!step) throw new Error('no box');
  const p = JSON.parse(step[1]) as Placed;
  const { width: W, height: H } = CANVAS;
  const [w, h] = [p.width * W, p.height * H];
  const [cx, cy] = [(p.x + p.width / 2) * W, (p.y + p.height / 2) * H];
  const turn = (p.rotation * Math.PI) / 180;
  const lean = Math.tan(((p.skewX ?? 0) * Math.PI) / 180);
  const corners = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => {
    const sx = x + y * lean;
    return [
      cx + sx * Math.cos(turn) - y * Math.sin(turn),
      cy + sx * Math.sin(turn) + y * Math.cos(turn),
    ];
  });
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
    width: w,
    height: h,
    rotation: p.rotation,
  };
}

export const alignPart = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Align', exact: true });
export const placePart = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Place and size' });
