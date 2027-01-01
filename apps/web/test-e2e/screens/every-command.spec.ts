import type { Page } from '@playwright/test';

import { addLayer, box, call, openImage } from '../engine/agent';
import { scene, startWithEveryModel } from '../engine/models/every-model';
import {
  expect,
  notBusy,
  settle,
  stubAgPsd,
  stubPaper,
  test,
  ui,
} from '../fixtures';

/*
 * Every command there is, done by a hand (docs/build/items/S-92.md): on a
 * photo, a text, a shape, a picture, several of them, and a selection,
 * each that can be done there is found by its name and
 * pressed, and something of it is seen: the photo, what opened, what is
 * said. The tools and the photo's values are `finder.spec.ts`'s.
 */

test.use({ diskProfile: true });

const PARTS = 4;
/** What changes nothing where it is that way already. */
const AS_IT_IS = new Set(['key:view.fit']);

type Made = { photoId: string; ids: string[]; at?: [number, number][] };
type Thing = [kind: string, values: Record<string, unknown>];

const photoWith = async (
  page: Page,
  things: Thing[],
  at?: Made['at'],
): Promise<Made> => {
  const photoId = await openImage(page, scene(1600, 1000));
  const ids: string[] = [];
  for (const [kind, values] of things) {
    ids.push((await addLayer(page, kind, values)).stepId as string);
  }
  return { photoId, ids, at };
};
const shape = (x: number, y: number): Thing => [
  'layer:shape',
  { placement: box(x, y, 0.25, 0.25), fill: '#3366ff', strokeWidth: 4 },
];
const text = (x: number, y: number): Thing => [
  'layer:text',
  { text: 'hello', position: 'free', placement: box(x, y, 0.3, 0.2) },
];
const picture = async (
  page: Page,
  ...at: [x: number, y: number][]
): Promise<Thing[]> => {
  const other = await openImage(page, scene(300, 200, 'other.png'));
  return at.map(([x, y]) => [
    'layer:image',
    { photos: [other], placement: box(x, y, 0.4, 0.4) },
  ]);
};

const SCENES: Record<string, (page: Page) => Promise<Made>> = {
  'a text': (page) => photoWith(page, [text(0.1, 0.1)]),
  'a shape': (page) => photoWith(page, [shape(0.3, 0.3)]),
  'two shapes': (page) =>
    photoWith(
      page,
      [shape(0.2, 0.2), shape(0.35, 0.35)],
      [
        [0.23, 0.23],
        [0.57, 0.57],
      ],
    ),
  'a shape and a text': (page) =>
    photoWith(
      page,
      [shape(0.2, 0.2), text(0.5, 0.5)],
      [
        [0.25, 0.25],
        [0.65, 0.6],
      ],
    ),
  'a picture': async (page) => photoWith(page, await picture(page, [0.2, 0.2])),
  'two pictures': async (page) =>
    photoWith(page, await picture(page, [0.1, 0.1], [0.4, 0.3]), [
      [0.15, 0.2],
      [0.75, 0.6],
    ]),
  'a selection': async (page) => {
    const made = await photoWith(page, []);
    await call(page, 'select_area', {
      photoId: null,
      how: 'replace',
      kind: 'rect',
      xy: [0.2, 0.2, 0.4, 0.4],
    });
    return made;
  },
};

const finder = (page: Page) =>
  page.getByRole('dialog', { name: 'Find a command' });
const open = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(finder(page)).toBeVisible();
};

type Command = { id: string; name: string };

/** What can be done now, but for the tools and the values. */
async function commands(page: Page): Promise<Command[]> {
  await open(page);
  const rows = finder(page).getByRole('option');
  // All of them drawn.
  for (let last = -1, now = await rows.count(); now !== last; ) {
    last = now;
    for (let i = 0; i < 6; i++) await page.keyboard.press('PageDown');
    now = await rows.count();
  }
  const all = await rows.evaluateAll((each) =>
    each.map((row) => ({
      id: row.getAttribute('data-command') ?? '',
      name: row.querySelector('span span')?.textContent ?? '',
    })),
  );
  await page.keyboard.press('Escape');
  await expect(finder(page)).toHaveCount(0);
  return [...new Map(all.map((each) => [each.id, each])).values()].filter(
    ({ id }) => !/^(tool|value|layer-value):/.test(id),
  );
}

/** All that a hand would see of what a command did, but the picture. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const words = (el: Element | null) =>
      (el as HTMLElement | null)?.innerText ?? '';
    const all = <T>(what: string, of: (el: HTMLInputElement) => T) =>
      [...document.querySelectorAll<HTMLInputElement>(what)].map(of);
    const at = document.activeElement;
    return JSON.stringify([
      location.pathname,
      all('[role=dialog], [role=menu], [role=alertdialog]', words),
      words(document.querySelector('[data-column]')),
      all('[data-column] input', ({ value, checked }) => [value, checked]),
      all(
        '[aria-pressed=true], [aria-checked=true], [aria-expanded=true], [aria-selected=true]',
        (el) => el.getAttribute('aria-label') ?? words(el),
      ),
      [at?.tagName, at?.id, at?.getAttribute('aria-label')],
      all('[data-zoom]', (el) => el.dataset.zoom),
      all('[data-lights]', (el) => el.dataset.lights),
      // A spinner that goes as one comes is as many svg as before.
      all('[data-seen]', (el) => el.dataset.seen),
      all('main svg, main canvas, [data-ruler]', () => 1).length,
    ]);
  });

/** What is said now. One that goes again is nothing a command did. */
const said = (page: Page) =>
  page.locator('[data-slot="toast"]').allInnerTexts();

/** Selects what a scene is about: one thing as its row does, two on the photo. */
async function select(page: Page, { photoId, ids, at }: Made) {
  if (!page.url().includes(photoId)) {
    await call(page, 'show', { what: 'photo', photoId });
  }
  if (ids.length) {
    await call(page, 'select', { photoId, id: ids[0], same: null });
  }
  if (!at) return;
  const { stage, column } = ui(page);
  const photo = await stage.boundingBox();
  if (!photo) throw new Error('no photo');
  for (const [index, [x, y]] of at.entries()) {
    await stage.click({
      position: { x: photo.width * x, y: photo.height * y },
      modifiers: index ? ['Shift'] : [],
    });
  }
  await expect(column.getByRole('heading', { level: 2 })).toHaveText(
    '2 selected',
  );
}

/** Does each command and puts everything back; those nothing was seen of. */
async function doEach(page: Page, made: Made, all: Command[]) {
  const { photoId } = made;
  let picked = 0;
  page.on('filechooser', () => picked++);
  page.on('download', () => picked++);
  page.on('popup', () => picked++);
  const history = async () =>
    (await call(page, 'history', { photoId, action: 'list' })) as {
      count: number;
      done: number;
      entries: { entryId: string }[];
    };
  const base = (await history()).entries.at(-1)?.entryId ?? null;
  // Something still at work then would come after: back to it once more.
  const { done: baseDone } = await history();
  const atBase = async () => {
    if ((await history()).done === baseDone) return;
    await call(page, 'history', { photoId, action: 'go', entryId: base });
    await settle(page);
  };
  const dead: string[] = [];
  for (const { id, name } of all) {
    await expect(async () => {
      await atBase();
      await select(page, made);
    }).toPass({ timeout: 30_000 });
    const before = await seen(page);
    const words = await said(page);
    const { count, done } = await history();
    const files = picked;
    await open(page);
    await finder(page).getByRole('combobox').fill(name);
    await finder(page)
      .locator(`[data-command=${JSON.stringify(id)}]`)
      .click();
    await expect(finder(page), id).toHaveCount(0);
    const didSomething = async () => {
      if (picked !== files || (await seen(page)) !== before) return true;
      const more = await said(page);
      if (more.length > words.length) return true;
      if (more.some((word) => !words.includes(word))) return true;
      const now = await history();
      return now.count !== count || now.done !== done;
    };
    await expect
      .poll(didSomething, { timeout: 5000 })
      .toBe(true)
      .catch(() => {
        if (!AS_IT_IS.has(id)) dead.push(`${name} (${id})`);
      });
    // What goes on with a word of it is over: it would come after what's next.
    await expect(
      page.locator('[data-slot="toast-icon"] .animate-spin'),
      `${name} (${id}) goes on`,
    ).toHaveCount(0, { timeout: 30_000 });
    // Back as it was: what opened, the tool in hand, the photo.
    const over = page.locator('[role=dialog], [role=menu], [role=alertdialog]');
    for (let i = 0; i < 4 && (await over.count()); i++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
    }
    await page.keyboard.press('Escape');
    await call(page, 'show', { what: 'photo', photoId });
    await page.keyboard.press('v');
    await call(page, 'history', { photoId, action: 'go', entryId: base });
    await notBusy(
      page,
      {
        timeout: 30_000,
      },
      'main [aria-busy="true"]',
    );
    await settle(page);
  }
  return dead;
}

async function start(page: Page) {
  test.setTimeout(480_000);
  await stubAgPsd(page);
  await stubPaper(page);
  await startWithEveryModel(page);
}

for (let part = 0; part < PARTS; part++) {
  test(`on a photo, each command does something or says why not (${part + 1} of ${PARTS})`, async ({
    page,
  }) => {
    await start(page);
    const made = await photoWith(page, []);
    const all = await commands(page);
    expect(all.length).toBeGreaterThan(200);
    const mine = all.filter((_, index) => index % PARTS === part);
    expect(await doEach(page, made, mine)).toEqual([]);
  });
}

for (const [name, make] of Object.entries(SCENES)) {
  test(`on ${name}, what can be done with it does something`, async ({
    page,
  }) => {
    await start(page);
    // What can be done on any photo is done on one.
    await photoWith(page, []);
    const any = new Set((await commands(page)).map(({ id }) => id));
    const made = await make(page);
    await select(page, made);
    const own = (await commands(page)).filter(({ id }) => !any.has(id));
    expect(own.length).toBeGreaterThan(5);
    expect(await doEach(page, made, own)).toEqual([]);
  });
}
