import { insertStep } from '@photo/doc';
import type { StepReport } from '@photo/engine';
import { expect, it, vi } from 'vitest';

/*
 * A large photo gone back to a value it had (or undone): the worker tells
 * what that step gave then at once, without its pixels (`pending`). Its
 * preview is the frame to show till its full size is told again, and its
 * thumbnail, there at once, stays the same picture after.
 */

type Handlers = {
  onStep: (report: StepReport) => void;
  onPreview: (report: object) => void;
  onOutput: (report: unknown, chain: string) => void;
};
const run = vi.hoisted(() => ({
  handlers: null as unknown,
  end: () => {},
}));
vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    open: async () => {},
    flush: () => {},
    close: () => {},
    run: (_: string, __: unknown, handlers: unknown) => {
      run.handlers = handlers;
      return new Promise((done) => {
        run.end = () => done('done');
      });
    },
  },
}));

const { usePhotoStore } = await import('../../src/entities/photo');
const { inputAt, rowThumbUrl } = await import(
  '../../src/entities/photo/model/selectors'
);
const store = () => usePhotoStore.getState();

it('shows the preview until full size is made again, and one thumbnail', async () => {
  store().addPhotos([
    {
      id: 'large',
      name: 'large.png',
      source: {
        blob: new Blob(['source'], { type: 'image/png' }),
        url: 'source',
        thumbUrl: 'source thumb',
        thumbBlob: new Blob(),
        width: 6000,
        height: 4000,
        type: 'image/png',
        size: 6,
      },
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  store().edit('large', (photo) =>
    insertStep(photo, { toolId: 'layer:exposure', index: 0, others: [] }),
  );
  await vi.waitFor(() => expect(run.handlers).not.toBeNull());
  const handlers = run.handlers as Handlers;
  const photo = store().photos.large;
  const [step] = photo.steps;
  const frame = () => inputAt(photo, store().results.large, 1);
  const thumb = () =>
    rowThumbUrl(photo, store().results.large, { kind: 'step', step, index: 0 });
  const report: StepReport = {
    stepId: step.id,
    chain: 'a',
    width: 6000,
    height: 4000,
    thumb: new Blob(['thumb']),
    passthrough: false,
  };

  handlers.onStep({ ...report, pending: true });
  // Before its preview is told, never the full size (which is waited for).
  await vi.waitFor(() =>
    expect(frame()).toMatchObject({ preview: true, version: 'a:preview' }),
  );
  const kept = thumb();
  expect(kept).toMatch(/^blob:/);
  handlers.onPreview(report);
  expect(frame()).toMatchObject({ preview: true, version: 'a:preview' });

  const revoked = vi.spyOn(URL, 'revokeObjectURL');
  handlers.onStep({ ...report, thumb: new Blob(['thumb']) });
  await vi.waitFor(() => expect(frame().preview).toBeUndefined());
  expect(frame().version).toBe('a');
  expect(store().results.large.previews).toEqual({});
  expect(thumb()).toBe(kept);
  expect(revoked).not.toHaveBeenCalledWith(kept);
  run.end();
});
