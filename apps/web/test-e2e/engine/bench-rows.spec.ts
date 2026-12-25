import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate } from './gpu-gates';

/*
 * What a row of G5's bench times (`performance-layer`), on a small
 * picture: a layer that changed no pixel is told as one with nothing to
 * do, though it gives a new picture; and each run works all of it out
 * again, not laid on as the warm-up left it.
 */

type Row = { passthrough: boolean; strokes?: number[] };

const row = (page: Page, kind: string, given?: Record<string, unknown>) =>
  gate<Row>(page, 'performance-layer', {
    kind,
    engine: 'gpu',
    runs: 2,
    given,
    width: 240,
    height: 160,
  });

test.beforeEach(async ({ page }) => {
  await start(page);
});

test('a layer that changes no pixel had nothing to do', async ({ page }) => {
  // Drawn over the picture, with nothing drawn: a new picture all the same.
  expect((await row(page, 'heal', { strokes: [] })).passthrough).toBe(true);
  for (const kind of [
    'heal',
    'clone',
    'patch',
    'dodge',
    'ntsc',
    'perspective-crop',
  ]) {
    expect((await row(page, kind)).passthrough, kind).toBe(false);
  }
});

test('the retouching rows each have something to do', async ({ page }) => {
  type Heavy = {
    name: string;
    kind: string;
    given: { strokes?: object[] };
    work?: string;
  };
  const { heavy } = await gate<{ heavy: Heavy[] }>(
    page,
    'performance-plan',
    {},
  );
  const rows = heavy.filter(({ kind }) =>
    ['patch', 'heal', 'red-eye'].includes(kind),
  );
  expect(rows.map(({ name }) => name)).toEqual([
    'patch person',
    'patch 81 %',
    'move person',
    'move large hole',
    'move person, plane',
    'heal 100 spots',
    'heal spot 20 %',
    'red-eye pet',
    'red-eye pet, bright sky',
    'red-eye, red dress',
  ]);
  for (const { name, kind, given, work } of rows) {
    const { passthrough, strokes } = await gate<Row>(
      page,
      'performance-layer',
      { kind, engine: 'gpu', runs: 1, given, work, width: 240, height: 160 },
    );
    expect(passthrough, name).toBe(false);
    if (kind === 'heal') {
      const painted = given.strokes?.length;
      expect(strokes, name).toEqual([painted, painted]);
    }
  }
});

test('the rows of 3D objects, patterns and graphs each have something to do', async ({
  page,
}) => {
  // One of them has 96,000 faces, and there is no GPU here.
  test.setTimeout(120_000);
  type Heavy = { name: string; kind: string; given: object };
  const { heavy } = await gate<{ heavy: Heavy[] }>(
    page,
    'performance-plan',
    {},
  );
  const rows = heavy.filter(({ name }) => /^3D |100%$|^graph /.test(name));
  expect(rows).toHaveLength(13);
  for (const { name, kind, given } of rows) {
    const { passthrough } = await gate<Row>(page, 'performance-layer', {
      kind,
      engine: 'gpu',
      runs: 1,
      given,
      width: 240,
      height: 160,
    });
    expect(passthrough, name).toBe(false);
  }
});

test('each run paints every stroke again', async ({ page }) => {
  for (const kind of ['heal', 'clone', 'dodge', 'paint', 'liquify']) {
    const { strokes, passthrough } = await row(page, kind);
    expect(passthrough, kind).toBe(false);
    // The warm-up's, then each timed run's.
    const [first] = strokes ?? [];
    expect(first, kind).toBeGreaterThan(0);
    expect(strokes, kind).toEqual([first, first, first]);
  }
});
