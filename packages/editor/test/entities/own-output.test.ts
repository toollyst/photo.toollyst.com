import { insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * render_photo and check take the photo's own file when they look at its
 * own document, so a long layer (denoise) is not computed twice. That file
 * must be the one its run made from that very document at full size:
 * never an earlier document's (a run that failed or was replaced, an edit
 * made meanwhile), never one still being computed, never a proposal's.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo');
const { ownOutputFile } = await import(
  '../../src/entities/photo/lib/render-steps'
);
const { noteOutputMadeFrom } = await import(
  '../../src/entities/photo/model/made-from'
);

const store = () => usePhotoStore.getState();

const asset = (blob: Blob) => ({
  blob,
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 100,
  height: 100,
  type: blob.type,
  size: blob.size,
});

/** An open photo with one layer, its run done: its output made from it. */
function computed(id: string) {
  store().addPhotos([
    {
      id,
      name: `${id}.png`,
      source: asset(new Blob(['source'], { type: 'image/png' })),
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  store().edit(id, (photo) =>
    insertStep(photo, { toolId: 'layer:denoise', index: 0, others: [] }),
  );
  const file = new Blob(['denoised'], { type: 'image/jpeg' });
  const photo = store().photos[id];
  noteOutputMadeFrom(id, photo);
  store().setOutput(id, asset(file), undefined, []);
  store().setComputing(id, false);
  return { file, document: { steps: photo.steps, groups: photo.groups } };
}

describe('the photo’s own file for its own document', () => {
  it('is the file its run made from that document', () => {
    const { file, document } = computed('done');
    expect(ownOutputFile('done', document)).toBe(file);
  });

  it('is not taken while the photo is still being computed', () => {
    const { document } = computed('busy');
    store().setComputing('busy', true);
    expect(ownOutputFile('busy', document)).toBeNull();
  });

  it('is not taken once the photo was edited: neither for the new document nor the old', () => {
    const { document: before } = computed('edited');
    store().edit('edited', (photo) =>
      insertStep(photo, { toolId: 'layer:adjust', index: 1, others: [] }),
    );
    store().setComputing('edited', false);
    const photo = store().photos.edited;
    // The run for the new document failed or was replaced: the output is
    // still the earlier document's.
    expect(
      ownOutputFile('edited', { steps: photo.steps, groups: photo.groups }),
    ).toBeNull();
    expect(ownOutputFile('edited', before)).toBeNull();
  });

  it('is not taken for a proposal on the photo', () => {
    const { document } = computed('proposed');
    const draft = insertStep(
      { ...store().photos.proposed, ...document },
      { toolId: 'layer:adjust', index: 1, others: [] },
    );
    if (!draft) throw new Error('no draft');
    expect(
      ownOutputFile('proposed', {
        steps: draft.steps,
        groups: document.groups,
      }),
    ).toBeNull();
  });

  it('is not taken before its run made any output', () => {
    store().addPhotos([
      {
        id: 'new',
        name: 'new.png',
        source: asset(new Blob(['source'], { type: 'image/png' })),
        steps: [],
        groups: {},
        selection: { kind: 'output' as const },
        createdAt: 0,
        updatedAt: 0,
      },
    ]);
    const photo = store().photos.new;
    expect(
      ownOutputFile('new', { steps: photo.steps, groups: photo.groups }),
    ).toBeNull();
  });
});
