import { addGuides, insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * An agent's proposal and what the person does meanwhile: Accept brings
 * in what the agent changed, never undoing what the person did (RT-111).
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo');
const { useProposalStore, proposedDocument } = await import(
  '../../src/features/proposal/model/store'
);

const blank = (id: string) => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 100,
    height: 100,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 0,
  updatedAt: 0,
});

const store = () => usePhotoStore.getState();
const proposals = () => useProposalStore.getState();
const guidesOf = (id: string) =>
  store().photos[id]?.layout?.guides?.map((guide) => guide.at);

describe('a proposal and the person’s edits meanwhile (RT-111)', () => {
  it('keeps the guide the person added while the agent’s layer was proposed', () => {
    store().addPhotos([blank('g')]);
    const photo = store().photos.g;
    const layer = insertStep(photo, {
      toolId: 'layer:adjust',
      index: 0,
      others: [],
    });
    if (!layer) throw new Error('no layer');
    proposals().propose('g', 'Claude', layer);
    // The person adds a guide: not a layer, the proposal still stands.
    store().edit('g', (now) => addGuides(now, [{ axis: 'x', at: 40 }]));
    expect(proposedDocument('g')?.proposed).toBe(true);
    proposals().accept('g');
    expect(store().photos.g?.steps.map((step) => step.toolId)).toEqual([
      'layer:adjust',
    ]);
    expect(guidesOf('g')).toEqual([40]);
  });

  it('no longer stands once the person changed what the agent changed', () => {
    store().addPhotos([blank('h')]);
    proposals().propose(
      'h',
      'Claude',
      addGuides(store().photos.h, [{ axis: 'y', at: 10 }]) as never,
    );
    // The person adds a guide of their own too: both are guides, so the
    // agent's (drafted on the guides as they were) no longer stands.
    store().edit('h', (now) => addGuides(now, [{ axis: 'x', at: 70 }]));
    expect(proposedDocument('h')?.proposed).toBe(false);
    proposals().accept('h');
    expect(guidesOf('h')).toEqual([70]);
  });
});
