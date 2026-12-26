import { selectArea } from '@photo/doc';
import type { AreaDraw } from '@photo/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

/** What each edge asked of the render worker was asked for. */
let asked: AreaDraw[] = [];

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  // The photo is computed again, as it says itself.
  schedulePipeline: (photoId: string) =>
    usePhotoStore.getState().setComputing(photoId, true),
}));
vi.mock('@photo/ui/components/toast', () => ({ toast: { add: vi.fn() } }));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: {
    asset: () => {},
    open: async () => ({}),
    answer: async () => ({ kind: 'none' }),
    areaEdge: async (_: string, area: AreaDraw) => {
      asked.push(area);
      return {};
    },
    selections: {
      whenLost: () => {},
      whenPaintLost: () => () => {},
      keepEdge: async () => ({ id: asked.length, laid: 0 }),
      letEdgeGo: () => {},
    },
  },
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { keepEdge } = await import(
  '../../src/features/area-selection/model/edging'
);

const store = () => usePhotoStore.getState();
const rest = () => new Promise((resolve) => setTimeout(resolve, 5));

const photo = (id: string): Photo => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 1000,
    height: 1000,
    type: 'image/png',
    size: 0,
  },
  steps: [
    {
      id: 'light',
      toolId: 'layer:adjust',
      values: { exposure: 0 },
      overrides: {},
      enabled: true,
    },
  ],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

let stop = () => {};
beforeEach(async () => {
  asked = [];
  store().addPhotos([photo('edges')], { open: false });
  store().setComputing('edges', false);
  store().edit('edges', (now) =>
    selectArea(now, {
      kind: 'color',
      x: 0.5,
      y: 0.5,
      tolerance: 20,
      contiguous: true,
    }),
  );
  store().setComputing('edges', false);
  stop = keepEdge('edges');
  await rest();
});
afterEach(() => {
  stop();
  store().removePhoto('edges');
});

it('a photo that is edited is drawn before the edge selected on it is asked for again', async () => {
  expect(asked).toHaveLength(1);
  store().updateStepValues('edges', 'light', { exposure: -1 });
  await rest();
  expect(store().computing.edges).toBe(true);
  expect(asked).toHaveLength(1);
  store().setComputing('edges', false);
  await rest();
  expect(asked).toHaveLength(2);
});
