import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  diffDocuments,
  duplicate,
  editStepProps,
  groupIntoBoard,
  groupSpan,
  jobsOf,
  moveLayers,
  type PhotoDocument,
  readDocument,
  recordCommand,
  type Step,
  type StepGroup,
  savedDocument,
  settle,
  stepRows,
} from '../src';
import { fastestOf, tenfoldBound } from './timing';

/*
 * Illustrator's layer budget (the user, 2026-10-23): a document of 30,000
 * layers opens, and an edit of it, its layer list and its file stay quick.
 * Each operation is timed on 3,000 layers and on 30,000: ten times the
 * layers may take ten times as long (a few times more for the garbage
 * collector and a busy machine), never a hundred times, as work that
 * compares every layer with every other did.
 */

/** `perLayer` shapes on each of `n / perLayer` layers (boards). */
function design(n: number, perLayer: number): PhotoDocument {
  const steps: Step[] = [];
  const groups: Record<string, StepGroup> = {};
  for (let b = 0; b < n / perLayer; b++) {
    const id = `layer-${b}`;
    groups[id] = { id, name: `Layer ${b}`, enabled: true, board: true };
    steps.push({
      id: `own-${b}`,
      toolId: BOARD_TOOL,
      values: {},
      enabled: true,
      groupId: id,
    });
    for (let i = 0; i < perLayer; i++) {
      const k = b * perLayer + i;
      steps.push({
        id: `shape-${k}`,
        toolId: 'layer:shape',
        values: {
          shape: k % 2 ? 'rect' : 'ellipse',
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
  return { steps, groups, selection: { kind: 'output' } };
}

/**
 * Times an operation (CPU time) on 3,000 and on 30,000 layers: it grows
 * about as the layers do, and stays well under ten seconds.
 */
async function expectLinear(make: (n: number) => () => unknown) {
  const small = await fastestOf(make(3_000));
  const large = await fastestOf(make(30_000));
  expect(large).toBeLessThan(tenfoldBound(small));
  expect(large).toBeLessThan(10_000);
}

const LAYOUTS = [
  { name: 'fifty shapes on each layer', perLayer: 50 },
  { name: 'each shape on a layer of its own', perLayer: 1 },
];

describe.each(LAYOUTS)('30,000 shapes, $name', ({ perLayer }) => {
  const documents = new Map<number, PhotoDocument>();
  /** The design of `n` shapes, settled as the store keeps it. */
  const of = (n: number) => {
    let made = documents.get(n);
    if (!made) {
      const raw = design(n, perLayer);
      made = settle(raw, raw);
      documents.set(n, made);
    }
    return made;
  };
  const middle = (doc: PhotoDocument) =>
    doc.steps[Math.floor(doc.steps.length / 2)];
  const settled = (
    doc: PhotoDocument,
    edit: Parameters<typeof settle>[1] | null,
  ): PhotoDocument => {
    if (!edit) throw new Error('nothing to do');
    return settle(doc, edit);
  };

  it('settles', { timeout: 300_000 }, async () => {
    expect(of(30_000).steps.length).toBeGreaterThanOrEqual(30_000);
    await expectLinear((n) => {
      const doc = of(n);
      return () => settle(doc, doc);
    });
  });

  it('sets a value on one layer', { timeout: 300_000 }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      return () =>
        settled(
          doc,
          editStepProps(doc, middle(doc).id, [['layer.opacity', 40]]),
        );
    });
  });

  it('moves a layer from the bottom to the top', {
    timeout: 300_000,
  }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      return () =>
        settled(
          doc,
          moveLayers(doc, [doc.steps[1].id], {
            at: 'over',
            id: doc.steps.at(-1)?.id ?? '',
          }),
        );
    });
  });

  it('records a value set and a move as an action', {
    timeout: 300_000,
  }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      const set = settled(
        doc,
        editStepProps(doc, middle(doc).id, [['layer.opacity', 40]]),
      );
      const moved = settled(
        set,
        moveLayers(set, [set.steps[1].id], {
          at: 'over',
          id: set.steps.at(-1)?.id ?? '',
        }),
      );
      return () => {
        const command = recordCommand(
          { label: 'Edit', before: doc, after: moved },
          new Set(),
        );
        if (!command?.changed?.length || !command.moved?.length) {
          throw new Error('the set and the move were not recorded');
        }
      };
    });
  });

  it('duplicates a layer', { timeout: 300_000 }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      return () =>
        settled(doc, duplicate(doc, { kind: 'step', stepId: middle(doc).id }));
    });
  });

  it('groups every layer into one', { timeout: 300_000 }, async () => {
    const all = (doc: PhotoDocument) =>
      doc.steps.filter((step) => step.toolId === BOARD_TOOL).map((s) => s.id);
    await expectLinear((n) => {
      const doc = of(n);
      const ids = all(doc);
      return () => settled(doc, groupIntoBoard(doc, ids, 'Everything'));
    });
  });

  it('lists its rows and finds a layer', { timeout: 300_000 }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      const last = Object.keys(doc.groups).at(-1) as string;
      return () => {
        stepRows(doc);
        groupSpan(doc, last);
      };
    });
  });

  it('makes the jobs again of only the layer an edit changed', {
    timeout: 300_000,
  }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      jobsOf(doc);
      const edited = settled(
        doc,
        editStepProps(doc, middle(doc).id, [['layer.opacity', 41]]),
      );
      return () => jobsOf(edited);
    });
  });

  it('says what an edit changed', { timeout: 300_000 }, async () => {
    await expectLinear((n) => {
      const doc = of(n);
      const moved = settled(
        doc,
        moveLayers(doc, [doc.steps[1].id], {
          at: 'over',
          id: doc.steps.at(-1)?.id ?? '',
        }),
      );
      return () => {
        const diff = diffDocuments(doc, moved);
        // The one layer moved, not the thousands it passed.
        expect(diff.moved.length).toBeLessThan(5);
      };
    });
  });

  it('is saved and read back whole', { timeout: 300_000 }, async () => {
    const doc = of(30_000);
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(doc))));
    expect(read.steps).toHaveLength(doc.steps.length);
    await expectLinear((n) => {
      const kept = of(n);
      return () =>
        readDocument(JSON.parse(JSON.stringify(savedDocument(kept))));
    });
  });
});
