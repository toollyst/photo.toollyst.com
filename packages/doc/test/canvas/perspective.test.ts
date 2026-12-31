import {
  cornersOnImage,
  type Placement,
  perspectivePreset,
  planeQuad,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  attachToPlane,
  BOARD_TOOL,
  type PhotoDocument,
  placedBox,
  releasePerspective,
  resizeCanvas,
  setPerspectiveGrid,
} from '../../src';
import { layoutOf } from '../../src/history/version';
import { pictureBox } from '../../src/photo/distort';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 800 };

/** An element on a layer of its own, with the box given, and its id. */
function placed(
  photo: PhotoDocument,
  toolId: string,
  values: Record<string, unknown> = {},
): { photo: PhotoDocument; id: string } {
  const placement: Placement = {
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.1,
    rotation: 15,
  };
  const made = after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Item',
      contents: [{ toolId, values: { placement, ...values } }],
      others: [],
    }),
  );
  const step = made.steps.find(
    (each) => each.toolId === toolId && !photo.steps.includes(each),
  );
  return { photo: made, id: step?.id as string };
}

const gridded = (photo: PhotoDocument) =>
  after(photo, setPerspectiveGrid(photo, { points: 2 }, FRAME));

describe('perspective grid', () => {
  it('sets a ready grid, changes its parts and takes it away', () => {
    const set = setPerspectiveGrid(EMPTY, { points: 2 }, FRAME);
    const made = after(EMPTY, set);
    expect(made.layout?.perspective).toEqual({
      ...perspectivePreset(2, FRAME),
      visible: true,
    });
    expect(set?.key).toBe('perspective-grid');
    const moved = after(
      made,
      setPerspectiveGrid(made, { left: { x: 0, y: 300 }, cell: 50 }, FRAME),
    );
    expect(moved.layout?.perspective?.left).toEqual({ x: 0, y: 300 });
    expect(moved.layout?.perspective?.cell).toBe(50);
    expect(moved.layout?.perspective?.right).toEqual(
      made.layout?.perspective?.right,
    );
    // Another number of points starts from that ready grid.
    const three = after(moved, setPerspectiveGrid(moved, { points: 3 }, FRAME));
    expect(three.layout?.perspective?.vertical).toBeDefined();
    expect(setPerspectiveGrid(three, { cell: -1 }, FRAME)).toBeNull();
    const gone = after(three, setPerspectiveGrid(three, null, FRAME));
    expect(gone.layout?.perspective).toBeUndefined();
    expect(setPerspectiveGrid(gone, null, FRAME)).toBeNull();
  });

  it('is kept with the document, and moves with the picture when the canvas grows', () => {
    const made = gridded(EMPTY);
    expect(layoutOf(JSON.parse(JSON.stringify(made.layout)))).toEqual(
      made.layout,
    );
    const grown = after(
      made,
      resizeCanvas(made, FRAME, {
        width: 1200,
        height: 800,
        anchor: 'right',
      }),
    );
    const before = made.layout?.perspective;
    const now = grown.layout?.perspective;
    expect(now?.origin.x).toBeCloseTo((before?.origin.x ?? 0) + 200, 6);
    expect(now?.left.x).toBeCloseTo((before?.left.x ?? 0) + 200, 6);
    expect(now?.right?.y).toBeCloseTo(before?.right?.y ?? 0, 6);
  });
});

describe('attach to perspective', () => {
  it('puts a picture’s corners on the plane', () => {
    const { photo, id } = placed(gridded(EMPTY), 'layer:bitmap', {
      image: 'asset-1',
    });
    const at = { id, plane: 'right' as const, x: 1, y: 0, width: 4, height: 2 };
    const edit = attachToPlane(photo, [at], FRAME);
    expect(edit?.result).toEqual([id]);
    const made = after(photo, edit);
    const step = made.steps.find((each) => each.id === id);
    const box = placedBox(step as never)?.box as Placement;
    const grid = made.layout?.perspective;
    const quad = planeQuad(grid as never, 'right', at) as number[];
    const corners = cornersOnImage(box, FRAME);
    corners.forEach((n, i) => {
      expect(n * (i % 2 ? FRAME.height : FRAME.width)).toBeCloseTo(quad[i], 3);
    });
  });

  it('bends a shape by a perspective envelope in the quad’s bounds', () => {
    const { photo, id } = placed(gridded(EMPTY), 'layer:shape', {
      shape: 'rect',
    });
    const at = { id, plane: 'left' as const, x: -6, y: 1, width: 3 };
    const made = after(photo, attachToPlane(photo, [at], FRAME));
    const values = made.steps.find((each) => each.id === id)?.values ?? {};
    expect(values.warp).toBe('perspective');
    const box = values.placement as Placement;
    expect(box.rotation).toBe(0);
    // Its size kept its shape: 0.2 × 0.1 of the frame is 2 : 0.8.
    const quad = planeQuad(made.layout?.perspective as never, 'left', {
      x: -6,
      y: 1,
      width: 3,
      height: 3 * (80 / 200),
    }) as number[];
    const mesh = values.warpMesh as { points: number[] };
    const toPx = (s: number, t: number) => [
      (box.x + s * box.width) * FRAME.width,
      (box.y + t * box.height) * FRAME.height,
    ];
    // The mesh's corners, row by row, are the quad's TL, TR, BL, BR.
    const [tl, tr, bl, br] = [0, 1, 2, 3].map((i) =>
      toPx(mesh.points[i * 2], mesh.points[i * 2 + 1]),
    );
    const want = [tl, tr, br, bl].flat();
    want.forEach((n, i) => {
      expect(n).toBeCloseTo(quad[i], 3);
    });
  });

  it('keeps a mirror, its corners swapped', () => {
    const { photo, id } = placed(gridded(EMPTY), 'layer:shape', {
      shape: 'rect',
    });
    const flipped = {
      ...photo,
      steps: photo.steps.map((each) =>
        each.id === id
          ? {
              ...each,
              values: {
                ...each.values,
                placement: {
                  ...(each.values.placement as Placement),
                  flipX: true,
                },
              },
            }
          : each,
      ),
    };
    const at = { id, plane: 'floor' as const, x: 0, y: 0, width: 2, height: 2 };
    const plain = after(photo, attachToPlane(photo, [at], FRAME));
    const mirrored = after(flipped, attachToPlane(flipped, [at], FRAME));
    const mesh = (doc: PhotoDocument) =>
      (
        doc.steps.find((each) => each.id === id)?.values.warpMesh as
          | { points: number[] }
          | undefined
      )?.points ?? [];
    const [a, b] = [mesh(plain), mesh(mirrored)];
    // Its own top left lands on the quad's top right.
    expect(b.slice(0, 2)).toEqual(a.slice(2, 4));
    expect(b.slice(4, 6)).toEqual(a.slice(6, 8));
    const box = mirrored.steps.find((each) => each.id === id)?.values
      .placement as Placement;
    expect(box.flipX).toBeUndefined();
  });

  it('puts text up a wall, set free, its warp in perspective', () => {
    const { photo, id } = placed(gridded(EMPTY), 'layer:text', {
      text: 'Hello',
      position: 'bottom',
    });
    const at = { id, plane: 'right' as const, x: 0, y: 1, height: 2 };
    const made = after(photo, attachToPlane(photo, [at], FRAME));
    const values = made.steps.find((each) => each.id === id)?.values ?? {};
    expect(values.position).toBe('free');
    expect(values.warp).toBe('perspective');
  });

  it('puts several on in one undo, leaving what can’t go', () => {
    const one = placed(gridded(EMPTY), 'layer:shape');
    const two = placed(one.photo, 'layer:bitmap', { image: 'a' });
    const edit = attachToPlane(
      two.photo,
      [
        { id: one.id, plane: 'floor', x: 0, y: 0 },
        { id: two.id, plane: 'left', x: -3, y: 0, width: 2 },
        { id: 'nothing', plane: 'left', x: 0, y: 0 },
        // Behind the viewer.
        { id: one.id, plane: 'right', x: -200, y: 0 },
      ],
      FRAME,
    );
    expect(edit?.result).toEqual([one.id, two.id]);
    expect(edit?.label).toBe('Attach to perspective');
    // No grid, nothing to put on.
    const bare = placed(EMPTY, 'layer:shape');
    expect(
      attachToPlane(
        bare.photo,
        [{ id: bare.id, plane: 'left', x: 0, y: 0 }],
        FRAME,
      ),
    ).toBeNull();
  });

  it('releases what is in perspective, flat in its box', () => {
    const one = placed(gridded(EMPTY), 'layer:shape');
    const two = placed(one.photo, 'layer:bitmap', { image: 'a' });
    const on = after(
      two.photo,
      attachToPlane(
        two.photo,
        [
          { id: one.id, plane: 'floor', x: 0, y: 0 },
          { id: two.id, plane: 'left', x: -3, y: 0 },
        ],
        FRAME,
      ),
    );
    const edit = releasePerspective(on, [one.id, two.id], FRAME);
    expect(edit?.result).toEqual([one.id, two.id]);
    const off = after(on, edit);
    const values = (id: string) =>
      off.steps.find((each) => each.id === id)?.values ?? {};
    expect(values(one.id).warp).toBe('none');
    expect((values(two.id).placement as Placement).corners).toBeUndefined();
    expect(releasePerspective(off, [one.id, two.id], FRAME)).toBeNull();
  });

  it('puts a layer of several things on a wall as one, and a mirrored picture still mirrored', () => {
    const board = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Sign',
        contents: [
          { toolId: 'layer:shape', values: {} },
          { toolId: 'layer:text', values: { text: 'OPEN' } },
        ],
        others: [],
      }),
    );
    const photo = gridded(board);
    const own = photo.steps.find(({ toolId }) => toolId === BOARD_TOOL);
    const rect = { x: 1, y: 2, width: 4, height: 3 };
    const on = { plane: 'right', ...rect } as const;
    const quadAt = () => {
      const grid = photo.layout?.perspective;
      return (grid && planeQuad(grid, 'right', rect)) ?? [];
    };
    const corners = (doc: PhotoDocument, id: string) => {
      const box = pictureBox(doc, id);
      return (box ? cornersOnImage(box, FRAME) : []).map(
        (n, i) => n * (i % 2 ? FRAME.height : FRAME.width),
      );
    };
    const laid = attachToPlane(photo, [{ id: String(own?.id), ...on }], FRAME);
    const made = after(photo, laid);
    for (const [i, n] of corners(made, String(own?.id)).entries()) {
      expect(n).toBeCloseTo(quadAt()[i], 2);
    }
    const off = releasePerspective(made, [String(own?.id)], FRAME);
    expect(
      pictureBox(after(made, off), String(own?.id))?.corners,
    ).toBeUndefined();

    const picture = placed(photo, 'layer:image', {
      placement: {
        x: 0.1,
        y: 0.1,
        width: 0.2,
        height: 0.2,
        rotation: 0,
        flipX: true,
      },
    });
    let doc = picture.photo;
    for (const _twice of [0, 1]) {
      doc = after(
        doc,
        attachToPlane(doc, [{ id: picture.id, ...on }], FRAME) ??
          attachToPlane(doc, [{ id: picture.id, ...on, x: 1.5 }], FRAME),
      );
      const [x0, , x1] = corners(doc, picture.id);
      // Its own top left is at the right still.
      expect(x0).toBeGreaterThan(x1);
    }
  });
});
