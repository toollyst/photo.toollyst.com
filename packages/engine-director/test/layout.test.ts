import { describe, expect, it } from 'vitest';

import {
  addBoard,
  type Edit,
  insertStep,
  type LayoutItem,
  layoutFindings,
  type PhotoDocument,
  placedItems,
  settle,
  toggleStep,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const after = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

const FRAME = { width: 1000, height: 1000 };

describe('placedItems', () => {
  it('lists what is drawn in a box, bottom to top, leaving hidden ones and tools out', () => {
    let photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Poster',
        contents: [
          { toolId: 'layer:shape', values: { placement: box(0, 0, 1, 0.2) } },
          {
            toolId: 'layer:text',
            values: {
              text: 'Hi',
              position: 'free',
              placement: box(0.1, 0.05, 0.5, 0.1),
            },
          },
        ],
        others: [],
      }),
    );
    photo = after(
      photo,
      insertStep(
        { ...photo, selection: { kind: 'output' } },
        {
          toolId: 'blur-image',
          index: photo.steps.length,
          values: {},
          others: [],
        },
      ),
    );
    const items = placedItems(photo, FRAME);
    expect(items.map((item) => item.step.toolId)).toEqual([
      'layer:shape',
      'layer:text',
    ]);
    expect(items[1]).toMatchObject({
      box: { x: 0.1, width: 0.5 },
      text: { overflow: 0, broken: false },
      layer: { kind: 'text', props: { text: 'Hi' } },
    });
    // Text in a fixed spot is only measured where text can be (a browser).
    const index = photo.steps.findIndex((step) => step.toolId === 'layer:text');
    const hidden = after(photo, toggleStep(photo, index));
    expect(placedItems(hidden, FRAME)).toHaveLength(1);
  });
});

describe('layoutFindings', () => {
  const text = (id: string, b: LayoutItem['box'], overflow = 0) => ({
    id,
    box: b,
    text: { overflow, broken: false },
  });

  it('finds nothing in a tidy layout', () => {
    expect(
      layoutFindings(
        [
          { id: 'bg', box: box(0, 0, 1, 1) },
          { id: 'bar', box: box(0, 0.8, 1, 0.2) },
          text('title', box(0.1, 0.1, 0.8, 0.2)),
          // Text on its bar is the design, not an overlap.
          text('caption', box(0.1, 0.85, 0.8, 0.1)),
        ],
        FRAME,
      ),
    ).toEqual([]);
  });

  it('says what is outside, cut off, running out of its box, on top of text and crowding an edge', () => {
    const findings = layoutFindings(
      [
        { id: 'lost', box: box(1.2, 0.2, 0.1, 0.1) },
        text('cut', box(0.8, 0.5, 0.4, 0.1)),
        text('long', box(0.1, 0.3, 0.5, 0.1), 0.6),
        { id: 'blob', box: box(0.4, 0.32, 0.3, 0.05) },
        { id: 'near', box: box(0.01, 0.7, 0.1, 0.1) },
        { id: 'bleed', box: box(-0.05, 0.9, 0.3, 0.1) },
      ],
      FRAME,
    );
    expect(findings).toEqual([
      { issue: 'outside', id: 'lost' },
      { issue: 'clipped', id: 'cut', off: 50 },
      { issue: 'overflow', id: 'long', by: 60 },
      { issue: 'overlap', ids: ['long', 'blob'], share: 67 },
      { issue: 'edge', id: 'near', gap: 1 },
    ]);
  });

  it('counts text over text, and a turned box by the room it takes', () => {
    const findings = layoutFindings(
      [
        text('a', box(0.1, 0.1, 0.4, 0.1)),
        text('b', box(0.45, 0.15, 0.4, 0.1)),
        // Turned 90°, a wide thin box stands up past the bottom.
        { id: 'turned', box: { ...box(0.3, 0.9, 0.4, 0.02), rotation: 90 } },
      ],
      FRAME,
    );
    expect(findings).toEqual([{ issue: 'overlap', ids: ['a', 'b'], share: 6 }]);
    expect(
      layoutFindings(
        [text('turned', { ...box(0.3, 0.9, 0.4, 0.02), rotation: 90 })],
        FRAME,
      ),
    ).toEqual([{ issue: 'clipped', id: 'turned', off: 28 }]);
  });
});
