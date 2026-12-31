import { describe, expect, it } from 'vitest';

import {
  addBoard,
  drawnPlacement,
  insertStep,
  type LayoutItem,
  layoutFindings,
  placedItems,
  shownPlacement,
  showsThrough,
  toggleStep,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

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
          toolId: 'layer:blur',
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

describe('drawnPlacement', () => {
  it('measures an image drawn whole by its picture’s shape, as the canvas shows it', () => {
    const { photo, id } = layered(EMPTY, 'layer:image', {
      values: { photos: ['wide.jpg'], placement: box(0.2, 0.2, 0.4, 0.4) },
    });
    const step = photo.steps.find((each) => each.id === id);
    if (!step) throw new Error('no image');
    // A picture twice as wide as tall, in a square box: half as tall.
    const wide = (photoId: string) => (photoId === 'wide.jpg' ? 2 : 0);
    const drawn = drawnPlacement(step, box(0.2, 0.2, 0.4, 0.4), FRAME, wide);
    expect(drawn.y).toBeCloseTo(0.3);
    expect(drawn.height).toBeCloseTo(0.2);
    expect(drawn.width).toBeCloseTo(0.4);
    // Not known: the box as it is.
    expect(drawnPlacement(step, box(0.2, 0.2, 0.4, 0.4), FRAME)).toEqual(
      box(0.2, 0.2, 0.4, 0.4),
    );
    expect(placedItems(photo, FRAME, wide)[0]?.box).toEqual(drawn);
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

  it('says when text on a path runs past its end', () => {
    expect(
      layoutFindings(
        [
          {
            id: 'around',
            box: box(0.2, 0.2, 0.4, 0.4),
            text: { overflow: 0, broken: false, hidden: 3 },
          },
        ],
        FRAME,
      ),
    ).toEqual([{ issue: 'past-path', id: 'around', letters: 3 }]);
  });

  it('counts text over text, and a turned box by the room it takes', () => {
    const findings = layoutFindings(
      [
        text('a', box(0.1, 0.1, 0.4, 0.1)),
        text('b', box(0.45, 0.15, 0.4, 0.1)),
        // Turned 90°, a wide thin box stands up past the bottom.
        { id: 'turned', box: { ...box(0.3, 0.9, 0.4, 0.04), rotation: 90 } },
      ],
      FRAME,
    );
    expect(findings).toEqual([{ issue: 'overlap', ids: ['a', 'b'], share: 6 }]);
    expect(
      layoutFindings(
        [text('turned', { ...box(0.3, 0.9, 0.4, 0.04), rotation: 90 })],
        FRAME,
      ),
    ).toEqual([{ issue: 'clipped', id: 'turned', off: 30 }]);
  });

  it('checks each item against the artboard it is on', () => {
    // Two pages side by side on a 2200 × 600 canvas, 100 px apart.
    const canvas = { width: 2200, height: 600 };
    const pages = [
      { name: 'Front', x: 0, y: 0, width: 1050, height: 600 },
      { name: 'Back', x: 1150, y: 0, width: 1050, height: 600 },
    ];
    const at = (x: number, y: number, w: number, h: number) =>
      box(x / 2200, y / 600, w / 2200, h / 600);
    const findings = layoutFindings(
      [
        // Fine on the front, and a band bleeding off the back's bottom.
        text('title', at(100, 100, 600, 100)),
        { id: 'band', box: at(1150, 560, 1050, 60) },
        // Text over the gap into the back page.
        text('across', at(950, 300, 400, 60)),
        // In the gap between the pages.
        { id: 'gap', box: at(1060, 200, 80, 80) },
        // Near the back page's left edge.
        { id: 'near', box: at(1160, 420, 100, 100) },
      ],
      canvas,
      0.03,
      pages,
    );
    expect(findings).toEqual([
      { issue: 'off-artboard', id: 'gap' },
      { issue: 'artboard-edge', id: 'across', artboard: 'Back', off: 50 },
      { issue: 'edge', id: 'near', gap: 1.7 },
    ]);
  });

  it('measures a slanted box by what it draws', () => {
    const upright = box(0.5, 0.3, 0.4, 0.4);
    expect(layoutFindings([text('slanted', upright)], FRAME)).toEqual([]);
    // Slanted 40°, its corners reach past the right edge.
    expect(
      layoutFindings([text('slanted', { ...upright, skewX: 40 })], FRAME),
    ).toMatchObject([{ issue: 'clipped', id: 'slanted' }]);
  });
});

describe('items on a smart object', () => {
  it('are where the layer shows them, not where they were laid out', () => {
    const frame = { width: 1000, height: 500 };
    // Two labels laid out on the same spot, shown at the left and the right.
    const label = (photo: typeof EMPTY, x: number) =>
      after(
        photo,
        addBoard(photo, {
          name: 'Label',
          values: {
            source: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
            placement: box(x, 0.1, 0.2, 0.4),
          },
          contents: [
            {
              toolId: 'layer:shape',
              values: { placement: box(0.4, 0.4, 0.2, 0.2) },
            },
          ],
          others: [],
        }),
      );
    const photo = label(label(EMPTY, 0.05), 0.7);
    const items = placedItems(photo, frame).filter(
      (item) => item.layer.kind === 'shape',
    );
    expect(items.map((item) => item.box.x)).toEqual([
      expect.closeTo(0.05, 6),
      expect.closeTo(0.7, 6),
    ]);
    expect(items[0].box.height).toBeCloseTo(0.4, 6);
    // So they do not cover each other.
    const findings = layoutFindings(
      items.map(({ step, box }) => ({ id: step.id, box })),
      frame,
    );
    expect(findings.filter((finding) => finding.issue === 'overlap')).toEqual(
      [],
    );
  });

  it('lean with the layer, so lines close together on a turned label do not cover each other', () => {
    const frame = { width: 1000, height: 1000 };
    const photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Label',
        values: {
          source: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
          placement: { ...box(0.3, 0.3, 0.4, 0.4), rotation: 15 },
        },
        contents: [
          {
            toolId: 'layer:shape',
            values: { placement: box(0.3, 0.4, 0.4, 0.05) },
          },
          {
            toolId: 'layer:shape',
            values: { placement: box(0.3, 0.46, 0.4, 0.05) },
          },
        ],
        others: [],
      }),
    );
    const items = placedItems(photo, frame).filter(
      (item) => item.layer.kind === 'shape',
    );
    expect(items[0].box.rotation).toBeCloseTo(15, 1);
    expect(items[0].box.width).toBeCloseTo(0.4, 6);
    const findings = layoutFindings(
      items.map(({ step, box }) => ({ id: step.id, box })),
      frame,
    );
    expect(findings.filter((finding) => finding.issue === 'overlap')).toEqual(
      [],
    );
  });
});

describe('a step shown through a smart object', () => {
  it('is told apart, with the box where it shows', () => {
    const frame = { width: 1000, height: 500 };
    const shape = { placement: box(0.4, 0.4, 0.2, 0.2) };
    const moved = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Label',
        values: {
          source: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
          placement: box(0.7, 0.1, 0.2, 0.4),
        },
        contents: [{ toolId: 'layer:shape', values: shape }],
        others: [],
      }),
    );
    const plain = after(
      moved,
      addBoard(moved, {
        name: 'Plain',
        contents: [{ toolId: 'layer:shape', values: shape }],
        others: [],
      }),
    );
    const [onLabel, onPlain] = plain.steps.filter(
      (step) => step.toolId === 'layer:shape',
    );
    expect(showsThrough(plain, onLabel)).toBe(true);
    expect(showsThrough(plain, onPlain)).toBe(false);
    // The layer's own step is its box already.
    const own = plain.steps.find(
      (step) => step.groupId === onLabel.groupId && step.id !== onLabel.id,
    );
    expect(own && showsThrough(plain, own)).toBe(false);
    expect(
      shownPlacement(plain, onLabel, shape.placement, frame),
    ).toMatchObject({
      x: expect.closeTo(0.7, 6),
      y: expect.closeTo(0.1, 6),
      width: expect.closeTo(0.2, 6),
      height: expect.closeTo(0.4, 6),
    });
    expect(shownPlacement(plain, onPlain, shape.placement, frame)).toBe(
      shape.placement,
    );
  });
});

describe('overlaps of turned boxes', () => {
  const frame = { width: 1000, height: 1000 };
  const line = (id: string, y: number, rotation: number): LayoutItem => ({
    id,
    box: { ...box(0.2, y, 0.6, 0.04), rotation },
    text: { overflow: 0, broken: false },
  });
  it('counts what the shapes cover, not the boxes round them', () => {
    // Two lines turned alike, one under the other: their upright bounds
    // meet, they do not.
    expect(
      layoutFindings([line('a', 0.4, 20), line('b', 0.46, 20)], frame).filter(
        (finding) => finding.issue === 'overlap',
      ),
    ).toEqual([]);
    // Crossing, they do.
    expect(
      layoutFindings([line('a', 0.4, 20), line('b', 0.4, -20)], frame).filter(
        (finding) => finding.issue === 'overlap',
      ),
    ).toHaveLength(1);
  });
});

describe('text on a path', () => {
  const frame = { width: 1000, height: 1000 };
  // Eight letters round a circle, each a small square: a badge's ring.
  const ring: LayoutItem = {
    id: 'ring',
    box: box(0.15, 0.15, 0.7, 0.7),
    text: {
      overflow: 0,
      broken: false,
      cells: Array.from({ length: 8 }, (_, i) => {
        const x = 0.5 + 0.3 * Math.cos((i * Math.PI) / 4);
        const y = 0.5 + 0.3 * Math.sin((i * Math.PI) / 4);
        return [
          [x - 0.03, y - 0.03],
          [x + 0.03, y - 0.03],
          [x + 0.03, y + 0.03],
          [x - 0.03, y + 0.03],
        ];
      }),
    },
  };
  const overlaps = (items: LayoutItem[]) =>
    layoutFindings(items, frame).filter(
      (finding) => finding.issue === 'overlap',
    );
  it('covers its letters, not the middle of the ring', () => {
    expect(
      overlaps([{ id: 'mark', box: box(0.35, 0.35, 0.3, 0.3) }, ring]),
    ).toEqual([]);
    // A bar across two of its eight letters does cover them.
    expect(
      overlaps([ring, { id: 'bar', box: box(0.1, 0.45, 0.8, 0.1) }]),
    ).toEqual([{ issue: 'overlap', ids: ['ring', 'bar'], share: 25 }]);
  });
});
