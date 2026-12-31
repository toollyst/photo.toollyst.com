import { gainMapJpeg } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import type { TestFile } from '../../fixtures';
import { encoded, jpegBytes, jpegFile } from '../light';

/** The light of `hdrPhoto`, left to right, in shares of white. */
export const HDR_LIGHTS = [0.2, 0.6, 1, 2, 4];

/**
 * A phone's HDR photo: bands of light, two stops past white the last, as a
 * JPEG with a gain map. The page is open.
 */
export async function hdrPhoto(
  page: Page,
  name = 'phone.jpg',
  width = 640,
  height = 400,
): Promise<TestFile> {
  const lightAt = (x: number) =>
    HDR_LIGHTS[Math.floor((x * HDR_LIGHTS.length) / width)];
  const front = (light: number) => (light * (1 + light / 16)) / (1 + light);
  const gray = (v: number): [number, number, number] => {
    const level = Math.round(255 * v);
    return [level, level, level];
  };
  const base = await jpegBytes(page, width, height, (x) =>
    gray(encoded(front(lightAt(x)))),
  );
  const gain = await jpegBytes(page, width, height, (x) =>
    gray(Math.log2(lightAt(x) / front(lightAt(x))) / 2.5),
  );
  return jpegFile(
    name,
    gainMapJpeg(base, gain, {
      baseHeadroom: 0,
      alternateHeadroom: 2,
      min: [0, 0, 0],
      max: [2.5, 2.5, 2.5],
      gamma: [1, 1, 1],
      baseOffset: [0, 0, 0],
      alternateOffset: [0, 0, 0],
      baseColors: true,
    }),
  );
}
