import { front, room } from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures';
import { DISTAGON, distagon, serveLenses } from '../../photo/lens/lens';
import {
  buildingPhoto,
  clearEdges,
  fisheyeSea,
  leansOf,
  levelsOf,
  type Sliders,
  scenePhoto,
} from '../../retouch/building-photo';
import { addLayer, call, openImage, photoOf, setValues, start } from '../agent';

/*
 * What straightens a photo's perspective by itself, told by how its edges
 * gather (docs/build/items/S-27.md), as an agent asks for it: the window's
 * small copy of the photo, the line worker, the lens's sliders.
 */

type By = 'auto' | 'full' | 'upright';
type Step = { stepId: string; toolId: string; values: Record<string, unknown> };

const LENS = 'layer:lens-correction';
const stepsOf = async (page: Page): Promise<Step[]> =>
  ((await photoOf(page, null, 'layers')) as { canvas?: Step[] }).canvas ?? [];
const slidersOf = async (page: Page) => {
  const lens = (await stepsOf(page)).find(({ toolId }) => toolId === LENS);
  const { rotate, vertical, horizontal, upright } = lens?.values ?? {};
  return {
    rotate: Number(rotate ?? 0),
    vertical: Number(vertical ?? 0),
    horizontal: Number(horizontal ?? 0),
    upright: upright ?? 'off',
  };
};

/** Asks for it; whether anything changed, and what is said of it. */
async function straighten(page: Page, by: By) {
  const { changed, note } = await call(page, 'straighten', {
    photoId: null,
    by,
  });
  return { changed, note: String(note ?? '') };
}

/** Its lines, which must be there, within 0.3° of straight. */
function straight(leans: number[]) {
  expect(leans).not.toEqual([]);
  for (const lean of leans) expect(Math.abs(lean)).toBeLessThan(0.3);
}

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
  test(`a building comes out straight, ${name}`, async ({ page }) => {
    test.setTimeout(60_000);
    await serveLenses(page);
    await start(page);
    await openImage(page, photo());
    await prepare?.(page);
    const others = async () =>
      (await stepsOf(page)).filter(({ toolId }) => toolId !== LENS);
    const before = await others();
    const sliders: unknown[] = [];
    for (const by of ['full', 'auto'] as const) {
      expect((await straighten(page, by)).changed).toBe(by === 'full');
      straight(Object.values(await leansOf(page)));
      straight(await levelsOf(page));
      expect(await clearEdges(page)).toBe(0);
      sliders.push(await slidersOf(page));
    }
    // Little of it is lost, so auto goes all the way; asked for again, it
    // is the same. What was set after the lens is as it was.
    expect(sliders[1]).toEqual(sliders[0]);
    expect(sliders[0]).toMatchObject({ upright: 'off' });
    expect(await others()).toEqual(before);
  });
}

/** Sliders this near those it was drawn by are within 0.2° of straight, wherever they are looked at. */
function near(
  made: Record<'rotate' | 'vertical' | 'horizontal', number>,
  [rotate, vertical, horizontal]: Sliders,
) {
  expect(Math.abs(made.rotate - rotate)).toBeLessThan(0.1);
  expect(Math.abs(made.vertical - vertical)).toBeLessThan(0.6);
  expect(Math.abs(made.horizontal - horizontal)).toBeLessThan(0.6);
}

test('auto straightens a front all it can and leave enough of it, and says what it left', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  const auto = async (by: Sliders) => {
    await openImage(page, scenePhoto(front, by));
    const said = await straighten(page, 'auto');
    const made = await slidersOf(page);
    await straighten(page, 'full');
    near(await slidersOf(page), by);
    return { ...made, note: said.note };
  };
  // Little is lost: both, all the way.
  const little = await auto([1.5, 14, 10]);
  near(little, [1.5, 14, 10]);
  expect(little.note).toBe('');
  // What lies level would take too much: the walls stand without it.
  const walls = await auto([1, 36, 30]);
  near(walls, [1, 36, 0]);
  expect(walls.note).toContain('Only its walls stand');
  // The walls would: as far as leaves enough.
  const steep = await auto([-1, 85, 8]);
  expect(steep.note).toContain('only part of the way');
  expect(steep.horizontal).toBe(0);
  expect(steep.vertical).toBeGreaterThan(60);
  expect(steep.vertical).toBeLessThan(80);
});

test('walls that ask for more than the sliders have go to their end, and it says so', async ({
  page,
}) => {
  await start(page);
  await openImage(page, scenePhoto(front, [0, 112, 0]));
  for (const by of ['upright', 'full'] as const) {
    const said = await straighten(page, by);
    expect(said.note).toContain('only part of the way');
    expect((await slidersOf(page)).vertical).toBe(100);
  }
});

test('a room whose walls lean 2.9° is not taken for a straight one', async ({
  page,
}) => {
  await start(page);
  for (const by of ['auto', 'full', 'upright'] as const) {
    await openImage(page, scenePhoto(room, [-1, 10, 0]));
    const said = await straighten(page, by);
    expect(said.changed).toBe(true);
    expect(said.note).not.toContain('straight already');
    near(await slidersOf(page), [-1, 10, 0]);
  }
});

test('a front that stands is straight already, and is again once it was leaned by hand', async ({
  page,
}) => {
  await start(page);
  await openImage(page, scenePhoto(front, [0, 0, 0]));
  const said = await straighten(page, 'auto');
  expect(said).toMatchObject({ changed: false });
  expect(said.note).toContain('straight already');
  expect(await stepsOf(page)).toEqual([]);
  const { stepId } = (await addLayer(page, LENS, { vertical: 40 })) as {
    stepId: string;
  };
  await straighten(page, 'upright');
  expect(await slidersOf(page)).toMatchObject({ vertical: 0, rotate: 0 });
  // An Upright of before is measured as it is drawn, and in no slider.
  for (const by of ['auto', 'full', 'upright'] as const) {
    await setValues(page, stepId, null, {
      'layer.upright': 'guided',
      'layer.guides': [
        { points: [0.2, 0.1, 0.3, 0.9], size: 1, erase: false },
        { points: [0.8, 0.1, 0.8, 0.9], size: 1, erase: false },
      ],
    });
    expect(await straighten(page, by)).toEqual({ changed: true, note: '' });
    expect(await slidersOf(page)).toEqual({
      rotate: 0,
      vertical: 0,
      horizontal: 0,
      upright: 'off',
    });
  }
});

test('a sea has nothing to go by, whichever is asked, and what to do is said', async ({
  page,
}) => {
  await start(page);
  await openImage(page, fisheyeSea().file);
  for (const by of ['auto', 'full', 'upright'] as const) {
    const { changed, note } = await straighten(page, by);
    expect(changed).toBe(false);
    expect(note).toContain('guides');
    expect(note).toContain('"level"');
  }
  const { changed } = await addLayer(page, LENS, { upright: 'full' });
  expect(changed).toBe(false);
  expect(await stepsOf(page)).toEqual([]);
});
