import {
  FACE_RUNTIME_URLS,
  keptItem,
  type StandInFace,
  standInLandmarks,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { call, keepModels, modelsKept, start } from '../engine/agent';
import { pixelPng, settle } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { standInRecognition } from './faces';
import type { Rgb } from './retouch';

/*
 * People drawn before a gray wall, their eyes open or shut, and a stand-in
 * face finder that finds each where it is drawn, in any part of a picture,
 * with its eyes as they are drawn. Who one is is told by the color they are
 * (`standInRecognition`).
 */

export type Drawn = StandInFace & {
  who: 'ann' | 'bo';
  /** The color of the eyes. */
  iris?: Rgb;
};

export const PEOPLE: Readonly<Record<Drawn['who'], Rgb>> = {
  ann: [240, 110, 40],
  bo: [15, 45, 225],
};
/** The wall behind them: gray, so what has a color is someone, and dark, so it says little of who. */
export const WALL_GRAY = 12;
const LID = 0.45;

/** Where a face's eye is, 0–1 of the picture as the face is. */
export const eyeAt = (
  { x, y, size }: StandInFace,
  side: 'left' | 'right',
): XY => [x + (side === 'left' ? -0.2 : 0.2) * size, y - 0.2 * size];

/** What is at a place, both in pixels of a picture `size` large: faces are square to its pixels, their size of its width. */
export const drawnAt =
  (faces: readonly Drawn[], [width, height]: XY, light = 1) =>
  (px: number, py: number): Rgb => {
    // Fine grain, as any photo has.
    const grain = (((px * 7 + py * 13) % 11) - 5) / 5;
    const lit = (color: readonly number[]) =>
      color.map((c) => Math.round(Math.min(255, c * light + grain))) as Rgb;
    for (const face of faces) {
      const { size, who, closed, iris = [40, 40, 40] } = face;
      const a = (size / 2) * width;
      const dx = px - face.x * width;
      const dy = py - face.y * height;
      const tall = (a * 1.3 * height) / width;
      if ((dx / a) ** 2 + (dy / tall) ** 2 > 1) continue;
      const skin = PEOPLE[who];
      for (const side of ['left', 'right'] as const) {
        const [ex, ey] = eyeAt(face, side);
        const [ax, ay] = [px - ex * width, py - ey * height];
        const [rx, ry] = [a * 0.2, (a * 0.08 * height) / width];
        if (closed) {
          if (Math.abs(ax) <= rx && Math.abs(ay) <= Math.max(1, ry * 0.08))
            return lit(skin.map((c) => c * LID));
        } else if ((ax / rx) ** 2 + (ay / ry) ** 2 <= 1) {
          if (Math.hypot(ax, ay) <= ry * 0.8) return lit(iris);
          return lit([225, 225, 225]);
        }
      }
      return lit(skin);
    }
    return lit([WALL_GRAY, WALL_GRAY, WALL_GRAY]);
  };

export const picture = (
  name: string,
  faces: readonly Drawn[],
  size: XY,
  light = 1,
) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(size[0], size[1], drawnAt(faces, size, light)),
});

const unit = (closed: boolean) =>
  standInLandmarks([{ x: 0, y: 0, size: 1, closed }])[0];

/** The runtime with a face finder that looks at the picture. */
const runtime = () =>
  `${standInRuntime([]).replace('export const FaceLandmarker', 'const NoFaces')}
const FACE = { open: ${JSON.stringify(unit(false))}, shut: ${JSON.stringify(unit(true))} };
export const FaceLandmarker = {
  async createFromOptions(_fileset, options) {
    if (!options.baseOptions.modelAssetBuffer.length) throw new Error('no model');
    return { detect: (image) => {
      // The squares it is shown for small faces: seen in the whole picture already.
      if (image instanceof OffscreenCanvas) return { faceLandmarks: [] };
      const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
      const [w, h] = [Math.round(image.width * scale), Math.round(image.height * scale)];
      const context = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, w, h);
      const { data } = context.getImageData(0, 0, w, h);
      const someone = (i) => data[i * 4 + 3] > 0 &&
        Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) -
        Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 40;
      const seen = new Uint8Array(w * h);
      const faceLandmarks = [];
      for (let from = 0; from < w * h; from++) {
        if (seen[from] || !someone(from)) continue;
        let [l, r, t, b, n] = [w, 0, h, 0, 0];
        const stack = [from];
        seen[from] = 1;
        while (stack.length) {
          const i = stack.pop();
          const [x, y] = [i % w, Math.floor(i / w)];
          n++;
          l = Math.min(l, x); r = Math.max(r, x + 1);
          t = Math.min(t, y); b = Math.max(b, y + 1);
          for (const next of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
            if (next < 0 || next >= w * h || seen[next] || !someone(next)) continue;
            seen[next] = 1;
            stack.push(next);
          }
        }
        if (n < 60) continue;
        const [x, y, size, tall] = [(l + r) / 2, (t + b) / 2, r - l, (b - t) / 1.3];
        // Beside the middle of an eye: white of it where it is open, a lid where it is shut.
        const at = Math.round(y - 0.2 * tall) * w + Math.round(x - 0.27 * size);
        const face = someone(at) || someone(at + w) ? FACE.shut : FACE.open;
        faceLandmarks.push(face.map((p) => ({ x: (x + p.x * size) / w, y: (y + p.y * tall) / h, z: 0 })));
      }
      return { faceLandmarks };
    } };
  },
};`;

/** Opens the app where people are found where they are drawn; `items`: whose models are on the device. */
export async function startWithEyes(
  page: Page,
  path = '/',
  items: readonly string[] = ['faces', 'people', 'identity'],
) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: runtime(),
    }),
  );
  await standInRecognition(page);
  if (items.length) await keepModels(page, items.flatMap(keptItem));
  await start(page, path);
  await modelsKept(page);
}

/** Goes to the open photo of that name, and which it is. */
export async function showPhoto(page: Page, name: string): Promise<string> {
  const { photos } = (await call(page, 'list_photos', {})) as {
    photos: { photoId: string; name: string }[];
  };
  const photo = photos.find((each) => each.name === name);
  if (!photo) throw new Error(`${name} isn’t open`);
  await call(page, 'show', { what: 'photo', photoId: photo.photoId });
  await settle(page);
  return photo.photoId;
}
