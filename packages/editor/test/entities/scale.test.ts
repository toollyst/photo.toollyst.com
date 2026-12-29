import {
  BOARD_TOOL,
  editStepProps,
  moveLayers,
  type PhotoDocument,
  type Step,
  type StepGroup,
  settle,
} from '@photo/doc';
import { fastestOf, tenfoldBound } from '@photo/engine/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  packProject,
  unpackProject,
} from '../../src/entities/photo/lib/project-format';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const store = () => usePhotoStore.getState();

// Edits far apart in time never merge into one undo step.
let clock = 1_000_000;
const now = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 5_000));
afterAll(() => now.mockRestore());

/*
 * Illustrator's layer budget (the user, 2026-10-23): a document of 30,000
 * layers opens, and each edit of it (settled, kept for undo) and its file
 * stay quick. Timed on 3,000 layers and on 30,000: ten times the layers
 * may take ten times as long and a few times more, never a hundred times.
 */

/** 30,000 shapes, fifty on each layer. */
function design(n: number): PhotoDocument {
  const steps: Step[] = [];
  const groups: Record<string, StepGroup> = {};
  for (let b = 0; b < n / 50; b++) {
    const id = `layer-${b}`;
    groups[id] = { id, name: `Layer ${b}`, enabled: true, board: true };
    steps.push({
      id: `own-${b}`,
      toolId: BOARD_TOOL,
      values: {},
      enabled: true,
      groupId: id,
    });
    for (let i = 0; i < 50; i++) {
      const k = b * 50 + i;
      steps.push({
        id: `shape-${k}`,
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: `#${(k % 4096).toString(16).padStart(3, '0')}`,
          placement: {
            x: (k % 200) / 200,
            y: (Math.floor(k / 200) % 150) / 150,
            width: 0.004,
            height: 0.005,
            rotation: 0,
          },
        },
        enabled: true,
        groupId: id,
      });
    }
  }
  const raw: PhotoDocument = { steps, groups, selection: { kind: 'output' } };
  return settle(raw, raw);
}

const source = {
  blob: new Blob(),
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 4000,
  height: 3000,
  type: 'image/png',
  size: 0,
};

/** Times on 3,000 and on 30,000 layers (CPU time): it grows about as the layers do. */
async function expectLinear(make: (n: number) => () => unknown) {
  const small = await fastestOf(make(3_000));
  const large = await fastestOf(make(30_000));
  expect(large).toBeLessThan(tenfoldBound(small));
}

/** Bytes a value holds, each object once however often it is reached. */
function retained(roots: unknown[]): number {
  const seen = new Set<object>();
  let bytes = 0;
  const walk = (value: unknown) => {
    if (typeof value === 'string') bytes += value.length;
    else if (typeof value === 'number' || typeof value === 'boolean')
      bytes += 8;
    if (typeof value !== 'object' || value === null || seen.has(value)) return;
    seen.add(value);
    const entries = Object.entries(value);
    bytes += 16 + entries.length * 8;
    for (const [key, item] of entries) {
      if (!Array.isArray(value)) bytes += key.length;
      walk(item);
    }
  };
  for (const root of roots) walk(root);
  return bytes;
}

describe('a document of 30,000 layers', () => {
  const opened = new Set<number>();
  /** The photo of `n` shapes, open in the store. */
  const open = (n: number) => {
    const id = `design-${n}`;
    if (!opened.has(n)) {
      opened.add(n);
      store().addPhotos([
        {
          id,
          name: `${id}.svg`,
          source,
          ...design(n),
          createdAt: 0,
          updatedAt: 0,
        },
      ]);
    }
    return id;
  };

  it('takes an edit and its undo in time that grows as its layers do', {
    timeout: 600_000,
  }, async () => {
    let round = 0;
    await expectLinear((n) => {
      const id = open(n);
      return () => {
        round += 1;
        store().edit(id, (doc) => {
          const step = doc.steps[Math.floor(doc.steps.length / 2)];
          return editStepProps(doc, step.id, [['layer.opacity', round % 100]]);
        });
      };
    });
    await expectLinear((n) => {
      const id = open(n);
      return () => {
        store().edit(id, (doc) =>
          moveLayers(doc, [doc.steps[1].id], {
            at: 'over',
            id: doc.steps.at(-1)?.id ?? '',
          }),
        );
        store().undo(id);
      };
    });
  });

  it('keeps its undo history as one copy and the changes', {
    timeout: 600_000,
  }, () => {
    const id = open(30_000);
    const photo = store().photos[id];
    if (!photo) throw new Error('no photo');
    const one = retained([photo.steps, photo.groups]);
    const history = store().undoStack[id] ?? [];
    expect(history.length).toBeGreaterThanOrEqual(3);
    // Every entry's before and after share all but the layer it changed.
    expect(retained([history])).toBeLessThan(one * 1.5);
  });

  it('saves and opens its project file', { timeout: 600_000 }, async () => {
    const id = open(30_000);
    const photo = store().photos[id];
    if (!photo) throw new Error('no photo');
    const project = (document: PhotoDocument) => ({
      name: 'design.svg',
      createdAt: 1,
      updatedAt: 2,
      source: {
        blob: new Blob(['x'], { type: 'image/png' }),
        width: 4000,
        height: 3000,
      },
      document,
      assets: new Map<string, Blob>(),
    });
    const read = await unpackProject(await packProject(project(photo)));
    expect(read.document.steps).toHaveLength(photo.steps.length);
    await expectLinear((n) => {
      const document = design(n);
      return async () => unpackProject(await packProject(project(document)));
    });
  });
});
