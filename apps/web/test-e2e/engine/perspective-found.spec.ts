import type { Page } from '@playwright/test';

import {
  buildingPhoto,
  clearEdges,
  fisheyeSea,
  leansOf,
} from '../building-photo';
import { expect, pixelPng, type TestFile, test } from '../fixtures';
import { DISTAGON, distagon, serveLenses } from '../lens';
import { addLayer, call, openImage, photoOf, setValues, start } from './agent';

/*
 * What straightens a photo's perspective, told by how its edges gather, the
 * way a button is to ask for it (docs/build/items/S-27.md): the window's
 * small copy of the photo, the line worker, the sliders to write.
 */

type Found = {
  found?: {
    perspective: Record<'rotate' | 'vertical' | 'horizontal', number>;
    changes: boolean;
    said: string | null;
  };
  problem?: string;
};

const find = (page: Page, photoId: string, by: 'auto' | 'full' | 'vertical') =>
  page.evaluate(
    ([id, way]) =>
      (
        window as unknown as {
          __photoE2E: {
            perspective(id: string, by: string): Promise<Found>;
          };
        }
      ).__photoE2E.perspective(id, way),
    [photoId, by],
  );

const CASES: {
  name: string;
  photo: () => ReturnType<typeof buildingPhoto>;
  prepare?: (page: Page) => Promise<unknown>;
}[] = [
  { name: 'as it was opened', photo: () => buildingPhoto() },
  {
    name: 'turned from its side, straightened and cropped',
    photo: () => buildingPhoto({ sideways: true }),
    prepare: async (page) => {
      await addLayer(page, 'layer:transform', { rotate: 90, angle: -2 });
      await addLayer(page, 'layer:crop', {
        area: { x: 0.03, y: 0.1, width: 0.94, height: 0.85 },
      });
    },
  },
  {
    name: 'with its lens profile on',
    photo: () => buildingPhoto({ lens: distagon() }),
    prepare: (page) =>
      call(page, 'copy_to_all_photos', {
        photoId: null,
        action: 'lens_profile',
        lens: { name: DISTAGON },
      }),
  },
];

for (const { name, photo, prepare } of CASES) {
  test(`the walls of a photo are found straight, ${name}`, async ({ page }) => {
    test.setTimeout(60_000);
    await serveLenses(page);
    await start(page);
    const photoId = await openImage(page, photo());
    await prepare?.(page);
    const before = await photoOf(page, null, 'layers');
    const { found } = await find(page, photoId, 'full');
    // Looking writes nothing.
    expect(await photoOf(page, null, 'layers')).toEqual(before);
    if (!found) throw new Error('nothing found');
    expect(found.changes).toBe(true);
    const { rotate, vertical, horizontal } = found.perspective;
    const values = { rotate, vertical, horizontal, constrain: true };
    const lens = (before.canvas as { stepId: string; toolId: string }[])?.find(
      ({ toolId }) => toolId === 'layer:lens-correction',
    );
    if (lens) {
      await setValues(
        page,
        lens.stepId,
        null,
        Object.fromEntries(
          Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
        ),
      );
    } else await addLayer(page, 'layer:lens-correction', values);
    const { left, right } = await leansOf(page);
    expect(Math.abs(left)).toBeLessThan(0.3);
    expect(Math.abs(right)).toBeLessThan(0.3);
    expect(await clearEdges(page)).toBe(0);
    // It is asked of the photo without what is written: the same again.
    const again = await find(page, photoId, 'full');
    expect(again.found?.perspective).toEqual(found.perspective);
    expect(again.found?.changes).toBe(false);
  });
}

/** A front of windows that a lens correction by these sliders makes straight. */
function frontPhoto(rotate: number, vertical: number, horizontal: number) {
  const [width, height] = [1200, 800];
  const half = Math.hypot(width, height) / 2;
  const turn = (rotate * Math.PI) / 180;
  const [kv, kh] = [vertical * 0.006, horizontal * 0.006];
  const near = (x: number, every: number) =>
    Math.abs(x - Math.round(x / every) * every);
  const light = (x: number, y: number) => {
    if (y < -0.38) return 215;
    if (y > 0.42) return 105;
    if (Math.abs(x) > 0.78) return 190;
    const [across, down] = [near(x, 0.13), near(y, 0.17)];
    if (across < 0.035 && down < 0.055) return 60;
    return across < 0.042 && down < 0.062 ? 235 : 165;
  };
  const buffer = pixelPng(width, height, (px, py) => {
    let sum = 0;
    for (let look = 0; look < 9; look++) {
      const x = (px + ((look % 3) + 0.5) / 3 - width / 2) / half;
      const y = (py + (Math.floor(look / 3) + 0.5) / 3 - height / 2) / half;
      const by = 1 - kv * y - kh * x;
      const [u, v] = [x / by, y / by];
      sum += light(
        u * Math.cos(turn) - v * Math.sin(turn),
        u * Math.sin(turn) + v * Math.cos(turn),
      );
    }
    const gray = Math.round(sum / 9);
    return [gray, gray, gray];
  });
  return { name: 'front.png', mimeType: 'image/png', buffer } as TestFile;
}

test('auto straightens a front all it can and leave enough of it, and says what it left', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  const auto = async (sliders: [number, number, number]) => {
    const photoId = await openImage(page, frontPhoto(...sliders));
    const { found: made } = await find(page, photoId, 'auto');
    const { found: whole } = await find(page, photoId, 'full');
    if (!made || !whole) throw new Error('nothing found');
    for (const [k, key] of (
      ['rotate', 'vertical', 'horizontal'] as const
    ).entries()) {
      const off = Math.abs(whole.perspective[key] - sliders[k]);
      expect(off, `${key} of ${sliders}`).toBeLessThan(k ? 0.6 : 0.1);
    }
    expect(whole.said).toBeNull();
    return { made, whole };
  };
  // Little is lost: both, all the way.
  const little = await auto([1.5, 14, 10]);
  expect(little.made).toEqual(little.whole);
  // What lies level would take too much: the walls stand without it.
  const { made } = await auto([1, 36, 30]);
  expect(made).toMatchObject({ said: 'uprights' });
  expect(made.perspective.horizontal).toBe(0);
  expect(made.perspective.vertical).toBeGreaterThan(35);
  // The walls would: as far as leaves enough.
  const steep = await auto([-1, 85, 8]);
  expect(steep.made).toMatchObject({ said: 'part' });
  expect(steep.made.perspective.horizontal).toBe(0);
  expect(steep.made.perspective.vertical).toBeGreaterThan(60);
  expect(steep.made.perspective.vertical).toBeLessThan(80);
});

test('a sea has nothing to go by, whichever is asked', async ({ page }) => {
  await start(page);
  const photoId = await openImage(page, fisheyeSea().file);
  for (const by of ['auto', 'full', 'vertical'] as const) {
    expect(await find(page, photoId, by)).toEqual({ problem: 'none' });
  }
});
