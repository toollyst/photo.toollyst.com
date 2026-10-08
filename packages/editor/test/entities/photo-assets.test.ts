import type { Making, PhotoDocument } from '@photo/engine-director';
import { describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: { asset: () => {} },
}));

const { addAsset, assetBlob } = await import(
  '../../src/entities/photo/model/assets'
);
const { usePhotoStore } = await import('../../src/entities/photo/model/store');

const pixels = (assetId: string): PhotoDocument => ({
  steps: [
    {
      id: assetId,
      toolId: 'layer:bitmap',
      values: { asset: assetId },
      enabled: true,
    },
  ],
  groups: {},
  selection: { kind: 'output' },
});

const photo = (id: string): Photo => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 10,
    height: 10,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

describe("a sample's making", () => {
  it('keeps its pictures while the photo is open, and lets them go with it', () => {
    addAsset(new Blob(['a']), 'drawn-then-removed');
    const making: Making = {
      by: 'ai',
      steps: [{ label: 'Paste', document: pixels('drawn-then-removed') }],
    };
    const store = usePhotoStore.getState();
    store.addPhotos([photo('sample'), photo('other')]);
    store.keepMaking('sample', making);

    store.removePhoto('other');
    expect(assetBlob('drawn-then-removed')).not.toBeNull();

    store.removePhoto('sample');
    expect(assetBlob('drawn-then-removed')).toBeNull();
    expect(usePhotoStore.getState().makings).toEqual({});
  });
});
