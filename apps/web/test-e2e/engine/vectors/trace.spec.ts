import type { Page } from '@playwright/test';

import { callTool, expect, stubVtracer, test } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  start,
  textOf,
} from '../agent';

/*
 * Image Trace (docs/local-models.md): the render worker draws the picture
 * and the trace worker traces it with VTracer, downloaded once from
 * jsDelivr (here from node_modules, the same file); the shapes come in as
 * path layers on a layer of their own. No screen offers it yet, so an agent
 * does it through the same edit a screen will call. A trace of minutes can
 * be stopped: by the toast's Cancel, or by the agent canceling its call.
 */

/** A white canvas with a red box on a layer of its own; the box's ids. */
async function redBox(page: Page) {
  await newCanvas(page, 400, 300, '#ffffff', 'logo');
  return (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
  })) as { stepId: string; layerId: string };
}

const fillsOf = (data: Record<string, unknown>) =>
  (data.paths as { fill: string }[]).map((path) => path.fill);

test('traces what shows into vector paths on a layer of its own, which draw it alone', async ({
  page,
}) => {
  const asked = await stubVtracer(page);
  await start(page);
  const box = await redBox(page);

  const made = await call(page, 'trace', {
    photoId: null,
    preset: 'logo',
    colors: 4,
    from: null,
  });
  expect(made).toMatchObject({
    changed: true,
    proposed: false,
    did: 'Image trace',
  });
  const fills = fillsOf(made);
  expect(fills.some((fill) => fill.startsWith('#f'))).toBe(true);
  expect(fills).toHaveLength(2);
  expect(asked.count).toBe(1);
  expect(textOf(await photoOf(page))).toContain('Image trace');

  // Without the box, the trace alone draws it.
  await call(page, 'remove', { photoId: null, id: box.layerId });
  const [inBox, blank] = await colorsAt(page, [
    [0.3, 0.3],
    [0.8, 0.8],
  ]);
  expect(near(inBox, [255, 0, 0], 24)).toBe(true);
  expect(near(blank, [255, 255, 255], 24)).toBe(true);
});

test('traces one layer alone, with the tracer it loaded once', async ({
  page,
}) => {
  const asked = await stubVtracer(page);
  await start(page);
  const box = await redBox(page);

  const first = await call(page, 'trace', {
    photoId: null,
    preset: 'photo',
    colors: null,
    from: null,
  });
  expect(first.changed).toBe(true);
  // The box alone: no white ground around it.
  const alone = await call(page, 'trace', {
    photoId: null,
    preset: 'logo',
    colors: null,
    from: box.stepId,
  });
  expect(alone.changed).toBe(true);
  expect(fillsOf(alone)).toHaveLength(1);
  expect(fillsOf(alone)[0]).toMatch(/^#f/);
  expect(asked.count).toBe(1);
});

type TraceClient = {
  holdTrace(ms: number): Promise<void>;
  startCall(name: string, args: unknown, mode: string): number;
  cancelCall(call: number): void;
  callResult(call: number): Promise<unknown>;
};

/** The next trace holds the trace worker's thread `ms`; resolves when it starts. */
const holdTrace = (page: Page, ms: number) =>
  page.evaluate(
    (held) =>
      (window as unknown as { __photoE2E: TraceClient }).__photoE2E.holdTrace(
        held,
      ),
    ms,
  );

const TRACE = { photoId: null, preset: 'logo', colors: null, from: null };

test('a slow trace’s toast stops it: nothing comes of it, and the agent is told', async ({
  page,
}) => {
  await stubVtracer(page);
  await start(page);
  await redBox(page);
  // As a large, grainy picture's trace does, for a minute.
  const holding = holdTrace(page, 60_000);
  const traced = callTool(page, 'trace', TRACE, 'auto');
  await holding;

  const toast = page.locator('[data-slot="toast-action"]', {
    hasText: 'Cancel',
  });
  await toast.click();
  const result = await traced;
  expect(result.isError).toBe(true);
  expect(result.text).toContain('The trace was stopped');
  await expect(
    page.getByText('The trace was stopped', { exact: true }),
  ).toBeVisible();
  expect(textOf(await photoOf(page))).not.toContain('Image trace');

  // The next trace starts the tracer again.
  const made = await call(page, 'trace', TRACE);
  expect(made.changed).toBe(true);
});

test('the agent’s cancel stops its trace: nothing comes of it', async ({
  page,
}) => {
  await stubVtracer(page);
  await start(page);
  await redBox(page);
  const holding = holdTrace(page, 60_000);
  const started = await page.evaluate(
    ([args]) =>
      (window as unknown as { __photoE2E: TraceClient }).__photoE2E.startCall(
        'trace',
        args,
        'auto',
      ),
    [TRACE] as const,
  );
  await holding;

  // notifications/cancelled for the call (a hang-up would not stop it).
  await page.evaluate(
    (call) =>
      (window as unknown as { __photoE2E: TraceClient }).__photoE2E.cancelCall(
        call,
      ),
    started,
  );
  expect(
    await page.evaluate(
      (call) =>
        (
          window as unknown as { __photoE2E: TraceClient }
        ).__photoE2E.callResult(call),
      started,
    ),
  ).toBe('canceled');
  await expect(
    page.getByText('The trace was stopped', { exact: true }),
  ).toBeVisible();
  expect(textOf(await photoOf(page))).not.toContain('Image trace');

  const made = await call(page, 'trace', TRACE);
  expect(made.changed).toBe(true);
});
