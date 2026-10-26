import { insertStep, stepRefs } from '@photo/doc';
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
  noteOutputMadeFrom(id, photo, `${id}:1`, new Map());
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

describe('the photo’s own file when it reads another photo', () => {
  /** An open photo `id` with no layers. */
  const open = (id: string) =>
    store().addPhotos([
      {
        id,
        name: `${id}.png`,
        source: asset(new Blob([id], { type: 'image/png' })),
        steps: [],
        groups: {},
        selection: { kind: 'output' as const },
        createdAt: 0,
        updatedAt: 0,
      },
    ]);

  /** The photo's run is done: its output, made from what it reads (`reads`). */
  const ran = (
    id: string,
    chain: string,
    reads: ReadonlyMap<string, string | undefined> | null,
  ) => {
    const file = new Blob([chain], { type: 'image/jpeg' });
    const photo = store().photos[id];
    noteOutputMadeFrom(id, photo, chain, reads);
    store().setOutput(id, asset(file), undefined, []);
    store().setComputing(id, false);
    return { file, document: { steps: photo.steps, groups: photo.groups } };
  };

  /** Photo `a` with an image layer showing photo `b`, both computed. */
  function reading(a: string, b: string) {
    open(b);
    store().edit(b, (photo) =>
      insertStep(photo, { toolId: 'layer:adjust', index: 0, others: [] }),
    );
    ran(b, `${b}:1`, new Map());
    open(a);
    store().edit(a, (photo) =>
      insertStep(photo, { toolId: 'layer:image', index: 0, others: [b] }),
    );
    expect(stepRefs(store().photos[a].steps)).toEqual([b]);
    return ran(a, `${a}:1`, new Map([[b, `${b}:1`]]));
  }

  const own = (id: string) => {
    const photo = store().photos[id];
    return ownOutputFile(id, { steps: photo.steps, groups: photo.groups });
  };

  it('is the file its run made while the photo it reads is as it was', () => {
    const { file } = reading('reads', 'read');
    expect(own('reads')).toBe(file);
  });

  it('is not taken once the photo it reads changed, until its own rerun is done', () => {
    reading('collage', 'piece');
    // The piece is edited: its run starts.
    store().edit('piece', (photo) =>
      insertStep(photo, { toolId: 'layer:vignette', index: 1, others: [] }),
    );
    store().setComputing('piece', true);
    expect(own('collage')).toBeNull();
    // The piece's run is done; the collage's rerun is not marked yet.
    ran('piece', 'piece:2', new Map());
    expect(store().computing.collage).toBeFalsy();
    expect(own('collage')).toBeNull();
    // The collage's rerun, made from the piece's new result, is done.
    const { file } = ran(
      'collage',
      'collage:2',
      new Map([['piece', 'piece:2']]),
    );
    expect(own('collage')).toBe(file);
  });

  it('is not taken when its run began while a photo it read was computing', () => {
    reading('early', 'late');
    ran('early', 'early:2', null);
    expect(own('early')).toBeNull();
  });
});
