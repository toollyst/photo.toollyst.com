import type { Page } from '@playwright/test';
import { addLayer, call, newCanvas, start } from '../engine/agent';
import {
  expect,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
} from '../fixtures';
import { selectedNow } from '../selection/selection';
import { steps } from './add-sheet';
import { dragThrough, seenAt, turnView } from './turned';

/*
 * The view turned and mirrored (docs/build/items/N-22.md): a hand does on
 * the photo what it does there with the view upright, with every tool.
 */

const SHAPE = {
  shape: 'rect',
  fill: '#cc3344',
  placement: { x: 0.3, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
};

/** Numbers of two documents, one beside the other. */
function numbersOf(value: unknown, at = ''): [string, number | string][] {
  if (typeof value === 'number') return [[at, value]];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, each]) =>
      /id$/i.test(key) ? [] : numbersOf(each, `${at}.${key}`),
    );
  }
  return [[at, String(value)]];
}

/** The parts saved as files of their own, where they lie on the photo. */
const sliced = (page: Page) =>
  page.locator('[data-slice]').evaluateAll((all) =>
    all.map((each) => {
      const { left, top, width, height } = (each as HTMLElement).style;
      return [left, top, width, height].map(Number.parseFloat);
    }),
  );

async function photoNow(page: Page) {
  await settle(page);
  return {
    steps: (await steps(page)).map(({ toolId, values }) => ({
      toolId,
      values,
    })),
    area: await selectedNow(page),
    slices: await sliced(page),
  };
}

const HANDS: [
  name: string,
  hand: (page: Page) => Promise<void>,
  opts?: { layer?: Record<string, unknown>; within?: number; but?: RegExp },
][] = [
  [
    'a layer moved',
    async (page) => {
      await dragThrough(page, [
        [0.45, 0.45],
        [0.6, 0.35],
      ]);
    },
    { layer: SHAPE },
  ],
  [
    'a layer sized by its corner',
    (page) =>
      dragThrough(
        page,
        [
          [0.6, 0.6],
          [0.8, 0.7],
        ],
        ['Shift'],
      ),
    { layer: SHAPE },
  ],
  [
    'a brush stroke',
    async (page) => {
      await page.keyboard.press('b');
      await dragThrough(page, [
        [0.2, 0.2],
        [0.5, 0.7],
        [0.8, 0.3],
      ]);
      await page.keyboard.press('Enter');
    },
  ],
  [
    'a shape drawn',
    async (page) => {
      await page.keyboard.press('u');
      await dragThrough(page, [
        [0.25, 0.3],
        [0.7, 0.6],
      ]);
    },
  ],
  [
    'a path with the pen',
    async (page) => {
      await page.keyboard.press('p');
      for (const [x, y] of [
        [0.2, 0.3],
        [0.5, 0.2],
        [0.7, 0.6],
      ]) {
        const [at] = await seenAt(page, [[x, y]]);
        await page.mouse.click(at.x, at.y);
        await page.waitForTimeout(350);
      }
      await page.keyboard.press('Enter');
    },
  ],
  [
    'a pencil line',
    async (page) => {
      await page.keyboard.press('n');
      await dragThrough(page, [
        [0.2, 0.3],
        [0.4, 0.6],
        [0.7, 0.4],
      ]);
      await page.keyboard.press('Enter');
    },
    { within: 0.01 },
  ],
  [
    'a gradient’s line',
    async (page) => {
      await page.keyboard.press('g');
      await dragThrough(page, [
        [0.35, 0.35],
        [0.55, 0.5],
      ]);
    },
    { layer: { ...SHAPE, fillStyle: 'gradient' } },
  ],
  [
    'a rectangle selected',
    async (page) => {
      await page.keyboard.press('m');
      await dragThrough(page, [
        [0.2, 0.3],
        [0.7, 0.8],
      ]);
    },
  ],
  [
    'a crop by its corner',
    async (page) => {
      await page.keyboard.press('c');
      await settle(page);
      await dragThrough(page, [
        [0, 0],
        [0.2, 0.25],
      ]);
      await page.keyboard.press('Enter');
    },
  ],
  [
    'a text put where it is pressed',
    async (page) => {
      await page.keyboard.press('t');
      await dragThrough(page, [
        [0.25, 0.3],
        [0.7, 0.6],
      ]);
      await page.keyboard.type('Turned');
      await page.keyboard.press('Escape');
    },
    // Letters are as large as they look, and the photo shows smaller turned.
    { but: /\.size$/ },
  ],
  [
    'a layer turned by its knob',
    async (page) => {
      const high = await ui(page).stage.evaluate((photo) =>
        Number.parseFloat(getComputedStyle(photo).height),
      );
      // On its stem, over the middle of the top edge.
      const [from, to] = await seenAt(page, [
        [0.45, 0.3 - 30 / high],
        [0.7, 0.45],
      ]);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
    },
    { layer: SHAPE, within: 0.02 },
  ],
  [
    'a lasso',
    async (page) => {
      await page.keyboard.press('l');
      await dragThrough(page, [
        [0.2, 0.3],
        [0.7, 0.3],
        [0.6, 0.8],
        [0.2, 0.3],
      ]);
    },
  ],
  [
    'a slice',
    async (page) => {
      await page.keyboard.press('Shift+X');
      await dragThrough(page, [
        [0.2, 0.3],
        [0.7, 0.8],
      ]);
    },
  ],
  [
    'a dimension',
    async (page) => {
      await page.keyboard.press('Shift+D');
      await dragThrough(page, [
        [0.2, 0.3],
        [0.7, 0.5],
      ]);
    },
  ],
  [
    'a part put in another place',
    async (page) => {
      await page.keyboard.press('s');
      const [from] = await seenAt(page, [[0.4, 0.4]]);
      await page.keyboard.down('Alt');
      await page.mouse.click(from.x, from.y);
      await page.keyboard.up('Alt');
      await dragThrough(page, [
        [0.7, 0.6],
        [0.8, 0.7],
      ]);
      await page.keyboard.press('Enter');
    },
    { layer: SHAPE },
  ],
  [
    'the photo pushed (liquify)',
    async (page) => {
      await page.keyboard.press('Shift+ControlOrMeta+X');
      await dragThrough(page, [
        [0.4, 0.4],
        [0.6, 0.5],
      ]);
      await page.keyboard.press('Enter');
    },
  ],
  [
    'a crop in perspective',
    async (page) => {
      await page.keyboard.press('Shift+C');
      await settle(page);
      await dragThrough(page, [
        [0, 0],
        [0.15, 0.2],
      ]);
      await page.keyboard.press('Enter');
    },
  ],
];

for (const [name, hand, { layer, within = 0.003, but } = {}] of HANDS) {
  test(`${name}, the same with the view turned and mirrored`, async ({
    page,
  }) => {
    const made = [];
    let before: unknown = null;
    for (const [turn, mirrored] of [
      [0, false],
      [30, true],
      [-90, false],
    ] as const) {
      await start(page);
      await newCanvas(page, 1200, 800);
      if (layer) {
        const { stepId } = await addLayer(page, 'layer:shape', layer);
        await call(page, 'select', { photoId: null, id: stepId, same: null });
      }
      await settle(page);
      before ??= await photoNow(page);
      if (turn) await turnView(page, turn, mirrored);
      await hand(page);
      made.push(await photoNow(page));
    }
    const [upright, ...turned] = made;
    // Something was done at all.
    expect(JSON.stringify(upright)).not.toBe(JSON.stringify(before));
    for (const one of turned) {
      const [a, b] = [numbersOf(upright), numbersOf(one)];
      expect(b.map(([at]) => at)).toEqual(a.map(([at]) => at));
      const far = a.flatMap(([at, was], index) => {
        if (but?.test(at)) return [];
        const now = b[index][1];
        return typeof was === 'number' && typeof now === 'number'
          ? Math.abs(was - now) > within * Math.max(1, Math.abs(was))
            ? [`${at}: ${was} → ${now}`]
            : []
          : was === now
            ? []
            : [`${at}: ${was} → ${now}`];
      });
      expect(far).toEqual([]);
    }
    await expect(ui(page).stage).toBeVisible();
  });
}

test('the wheel zooms toward the pointer, the hand and the arrows go the way they are seen to', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 2400, 1600);
  const { stepId } = await addLayer(page, 'layer:shape', SHAPE);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await settle(page);
  await turnView(page, 90);
  const box = async () => {
    const [step] = await steps(page);
    return step.values?.placement as { x: number; y: number };
  };
  const was = await box();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box()).y).toBeLessThan(was.y);
  expect((await box()).x).toBeCloseTo(was.x, 9);

  // A whole pixel, as the wheel says it; and what of the photo is there, a quarter turned.
  const [near] = await seenAt(page, [[0.4, 0.7]]);
  const at = { x: Math.round(near.x), y: Math.round(near.y) };
  const [corner, end] = await seenAt(page, [
    [0, 0],
    [1, 1],
  ]);
  const place = [
    (at.y - corner.y) / (end.y - corner.y),
    (at.x - corner.x) / (end.x - corner.x),
  ];
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -50);
  await page.keyboard.up('Control');
  await settle(page);
  const [still] = await seenAt(page, [place]);
  expect(Math.hypot(still.x - at.x, still.y - at.y)).toBeLessThan(0.5);

  await page.keyboard.press('h');
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + 20, { steps: 4 });
  await page.mouse.up();
  const [moved] = await seenAt(page, [place]);
  expect(moved.x - still.x).toBeCloseTo(60, 0);
  expect(moved.y - still.y).toBeCloseTo(20, 0);
});

test('the view is turned by a drag, by steps with ⇧, and stood upright; the photo stays', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 1200, 800);
  const bar = page.locator('[data-turn-bar]');
  await page.keyboard.press('Shift+H');
  const [middle] = await seenAt(page, [[0.5, 0.5]]);
  await page.mouse.move(middle.x + 200, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 180, middle.y + 90, { steps: 5 });
  await expect(bar.getByRole('textbox')).toHaveValue('26.6');
  await page.keyboard.down('Shift');
  await page.mouse.move(middle.x + 180, middle.y + 92, { steps: 2 });
  await expect(bar.getByRole('textbox')).toHaveValue('30');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  // Nothing of it is the photo's.
  expect(await steps(page)).toEqual([]);
  await expect(
    ui(page).dock.getByRole('button', { name: 'Undo' }),
  ).toBeDisabled();
  // Rulers wait for it to be upright, and say so.
  await page.keyboard.press('Shift+R');
  await expect(
    page.getByText('Rulers show once the view is upright'),
  ).toBeVisible();
  await page.keyboard.press('Shift+R');
  await bar.getByRole('button', { name: 'Stand the view upright' }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator('[data-turned]')).toHaveCount(0);
});

test('a photo of 24 megapixels is turned as it lies: nothing of it is drawn again', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('large.png', 6000, 4000, [90, 120, 60]),
  ]);
  await settle(page);
  await page.keyboard.press('Shift+H');
  const [middle] = await seenAt(page, [[0.5, 0.5]]);
  await page.evaluate(() => {
    const drawn = { times: 0 };
    Object.assign(window, { drawn });
    const { prototype } = CanvasRenderingContext2D;
    for (const name of ['drawImage', 'putImageData'] as const) {
      const own = prototype[name] as (...of: unknown[]) => void;
      Object.assign(prototype, {
        [name](this: CanvasRenderingContext2D, ...of: unknown[]) {
          drawn.times++;
          return own.apply(this, of);
        },
      });
    }
  });
  await page.mouse.move(middle.x + 200, middle.y);
  await page.mouse.down();
  for (let at = 1; at <= 30; at++) {
    const angle = (at / 30) * 2.4;
    await page.mouse.move(
      middle.x + 200 * Math.cos(angle),
      middle.y + 200 * Math.sin(angle),
    );
  }
  await expect(
    page.locator('[data-turn-bar]').getByRole('textbox'),
  ).toHaveValue('137.5');
  await page.mouse.up();
  await settle(page);
  expect(
    await page.evaluate(
      () => (window as unknown as { drawn: { times: number } }).drawn.times,
    ),
  ).toBe(0);
});
