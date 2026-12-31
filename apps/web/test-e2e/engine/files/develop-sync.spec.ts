import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  refused,
  setValues,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Lightroom's profiles under the sliders, Match Total Exposures, Auto and
 * Auto Sync, as an agent drives them.
 */

const spread = (rgb: number[]) => Math.max(...rgb) - Math.min(...rgb);
const light = (rgb: number[]) => (rgb[0] + rgb[1] + rgb[2]) / 3;

test('a profile sets the look under the sliders: Vivid more color, Monochrome none, Standard as it is', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#808080');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#4a8c32',
    placement: box(0, 0, 0.5, 1),
  });
  const { stepId } = await addLayer(page, 'layer:adjust', {
    profile: 'standard',
  });
  const [green, gray] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(green, [74, 140, 50])).toBe(true);

  await setValues(page, String(stepId), { profile: 'vivid' });
  const [vivid] = await colorsAt(page, [[0.25, 0.5]]);
  expect(spread(vivid)).toBeGreaterThan(spread(green) + 8);

  await setValues(page, String(stepId), { profile: 'monochrome' });
  const [mono, monoGray] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(spread(mono)).toBeLessThanOrEqual(2);
  // Gray stays near gray; the amount scales the look.
  expect(Math.abs(light(monoGray) - light(gray))).toBeLessThan(12);
  await setValues(page, String(stepId), {
    profile: 'monochrome',
    profileAmount: 50,
  });
  const [half] = await colorsAt(page, [[0.25, 0.5]]);
  expect(spread(half)).toBeGreaterThan(10);
  expect(spread(half)).toBeLessThan(spread(green));
});

test('matches the other photos’ exposure to one’s brightness, each its own undo', async ({
  page,
}) => {
  await start(page);
  const bright = await newCanvas(page, 120, 80, '#a0a0a0', 'bright');
  const dark = await newCanvas(page, 120, 80, '#505050', 'dark');
  const light2 = await newCanvas(page, 120, 80, '#e0e0e0', 'light');
  const matched = await call(page, 'copy_to_all_photos', {
    photoId: bright,
    action: 'match_exposures',
  });
  const results = matched.photos as {
    photoId: string;
    exposure: number;
    changed: boolean;
  }[];
  expect(results.map((each) => each.photoId)).toEqual([dark, light2]);
  expect(results[0].exposure).toBeGreaterThan(0);
  expect(results[1].exposure).toBeLessThan(0);
  expect(results.every((each) => each.changed)).toBe(true);

  const [reference] = await colorsAt(page, [[0.5, 0.5]], bright);
  for (const id of [dark, light2]) {
    const [now] = await colorsAt(page, [[0.5, 0.5]], id);
    expect(Math.abs(light(now) - light(reference))).toBeLessThan(5);
  }
  expect(textOf(await photoOf(page, bright))).not.toContain('layer:adjust');
  await undo(page, dark);
  expect(textOf(await photoOf(page, dark))).not.toContain('layer:adjust');
});

test('a clear canvas open beside them is left out, not a stop to the rest', async ({
  page,
}) => {
  await start(page);
  const bright = await newCanvas(page, 120, 80, '#a0a0a0', 'bright');
  const clear = await newCanvas(page, 120, 80, 'transparent', 'clear');
  const dark = await newCanvas(page, 120, 80, '#505050', 'dark');
  const matched = await call(page, 'copy_to_all_photos', {
    photoId: bright,
    action: 'match_exposures',
  });
  const results = matched.photos as {
    photoId: string;
    changed?: boolean;
    skipped?: string;
  }[];
  expect(results.map((each) => [each.photoId, !!each.skipped])).toEqual([
    [clear, true],
    [dark, false],
  ]);
  expect(results[1].changed).toBe(true);
  // Auto on the clear one alone has nothing to go on.
  expect(
    await refused(page, 'copy_to_all_photos', {
      photoId: clear,
      to: [clear],
      action: 'auto',
    }),
  ).toContain('nothing to measure');
});

test('Auto warms a dim blue photo and brings it up, one undo', async ({
  page,
}) => {
  await start(page);
  const photoId = await newCanvas(page, 200, 100, '#283040', 'dim');
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#58607a', placement: box(0.5, 0, 0.5, 1) },
    null,
    photoId,
  );
  const [before] = await colorsAt(page, [[0.25, 0.5]], photoId);
  const done = await call(page, 'copy_to_all_photos', {
    photoId,
    action: 'auto',
  });
  const [result] = done.photos as {
    set: Record<string, number>;
    changed: boolean;
  }[];
  expect(result.changed).toBe(true);
  expect(result.set.temperature).toBeGreaterThan(0);
  expect(result.set.exposure).toBeGreaterThan(0);
  // The dark half brought up, the cast taken out.
  const [after] = await colorsAt(page, [[0.25, 0.5]], photoId);
  expect(light(after), JSON.stringify(result.set)).toBeGreaterThan(
    light(before) + 20,
  );
  expect(after[2] - after[0]).toBeLessThan(before[2] - before[0]);
  expect(textOf(await photoOf(page, photoId))).toContain('layer:tone');
  await undo(page, photoId);
  const undone = textOf(await photoOf(page, photoId));
  expect(undone).not.toContain('layer:adjust');
  expect(undone).not.toContain('layer:tone');
});

test('auto sync carries each change to one photo onto the others until it is off', async ({
  page,
}) => {
  await start(page);
  const lead = await newCanvas(page, 100, 100, '#808080', 'lead');
  const other = await newCanvas(page, 100, 100, '#808080', 'other');
  const { stepId } = await addLayer(
    page,
    'layer:adjust',
    { exposure: 10 },
    null,
    lead,
  );
  // Off until turned on, and only with permission to change photos.
  expect(textOf(await photoOf(page, other))).not.toContain('layer:adjust');
  expect(
    await refused(
      page,
      'copy_to_all_photos',
      { photoId: lead, action: 'auto_sync_on' },
      'propose',
    ),
  ).toContain('permission');

  const on = await call(page, 'copy_to_all_photos', {
    photoId: lead,
    to: [other],
    action: 'auto_sync_on',
  });
  expect(on.autoSync).toEqual({ from: lead, to: [other], only: null });
  await setValues(page, String(stepId), { contrast: 40 }, null, lead);
  const carried = textOf(await photoOf(page, other, 'layers'));
  expect(carried).toContain('layer:adjust');
  expect(carried).toContain('"contrast":40');
  // Only the value moved: the other's exposure is its own.
  expect(carried).not.toContain('"exposure":10');
  // One undo there takes it back.
  await undo(page, other);
  expect(textOf(await photoOf(page, other))).not.toContain('layer:adjust');

  await call(page, 'copy_to_all_photos', {
    photoId: lead,
    action: 'auto_sync_off',
  });
  await setValues(page, String(stepId), { contrast: 60 }, null, lead);
  expect(textOf(await photoOf(page, other))).not.toContain('layer:adjust');
});

test('a local adjustment syncs as Masking: its mask found again on each photo', async ({
  page,
}) => {
  await start(page);
  const lead = await newCanvas(page, 100, 100, '#d02020', 'lead');
  const red = await newCanvas(page, 100, 100, '#d02020', 'red');
  const blue = await newCanvas(page, 100, 100, '#2040d0', 'blue');
  // Darker where the photo is red: a mask of the reds, worked out live.
  const { stepId } = await addLayer(
    page,
    'layer:adjust',
    { exposure: -80 },
    null,
    lead,
  );
  await call(page, 'select_area', {
    photoId: lead,
    how: 'add',
    xy: null,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: 'reds',
    colors: null,
    strokes: null,
    channel: null,
    mask: stepId,
    people: null,
    kind: 'range',
  });
  const [darkened] = await colorsAt(page, [[0.5, 0.5]], lead);
  expect(darkened[0]).toBeLessThan(0xd0 - 40);

  await call(page, 'copy_to_all_photos', {
    photoId: lead,
    to: [red, blue],
    only: ['masks'],
  });
  // The red photo darkens as the lead did; the blue has no reds to find.
  const [onRed] = await colorsAt(page, [[0.5, 0.5]], red);
  expect(Math.abs(onRed[0] - darkened[0])).toBeLessThan(4);
  const [onBlue] = await colorsAt(page, [[0.5, 0.5]], blue);
  expect(near(onBlue, [0x20, 0x40, 0xd0])).toBe(true);
  expect(textOf(await photoOf(page, blue, 'layers'))).toContain('"area"');
});
