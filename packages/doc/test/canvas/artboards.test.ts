import { anchorShare, MAX_ARTBOARDS, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  ARTBOARDS_TOOL,
  addArtboard,
  artboardAt,
  artboardGrid,
  artboardsOf,
  CANVAS_TOOL,
  canvasSize,
  editArtboard,
  type PhotoDocument,
  reframeArea,
  reframeStep,
  reframeValue,
  removeArtboard,
  resizeCanvas,
  setArtboards,
  stepZone,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

const CARD = { width: 1050, height: 600 };
const FRONT = { name: 'Front', x: 0, y: 0, width: 1050, height: 600 };

const valuesOfStep = (photo: PhotoDocument, toolId: string) => {
  const step = photo.steps.find((each) => each.toolId === toolId);
  const tool = getTool(toolId);
  if (!step || !tool) throw new Error(`no ${toolId}`);
  return valuesOf(tool, step);
};

describe('artboards', () => {
  it('keeps the pages in an export setting, after the layers', () => {
    const photo = after(EMPTY, setArtboards(EMPTY, [FRONT]));
    const text = add(EMPTY, 'layer:text');
    const withText = after(text, setArtboards(text, [FRONT]));
    expect(tools(photo)).toEqual([ARTBOARDS_TOOL]);
    expect(stepZone({ toolId: ARTBOARDS_TOOL })).toBe('export');
    expect(tools(withText).at(-1)).toBe(ARTBOARDS_TOOL);
    expect(artboardsOf(photo)?.boards).toEqual([FRONT]);
    // The same pages again change nothing; none takes the step away.
    expect(setArtboards(photo, [FRONT])).toBeNull();
    expect(tools(after(photo, setArtboards(photo, [])))).toEqual([]);
    expect(artboardsOf(EMPTY)).toBeNull();
  });

  it('adds a page beside the canvas, growing it and keeping the layers in place', () => {
    const { photo: start, id } = layered(EMPTY, 'layer:text', {
      values: {
        position: 'free',
        placement: { x: 0.1, y: 0.2, width: 0.5, height: 0.25, rotation: 0 },
      },
    });
    const edit = addArtboard(start, CARD, { name: 'Back' });
    const photo = after(start, edit);
    expect(edit?.result).toEqual({
      name: 'Back',
      x: 1150,
      y: 0,
      width: 1050,
      height: 600,
    });
    expect(artboardsOf(photo)?.boards.map((board) => board.name)).toEqual([
      'Artboard 1',
      'Back',
    ]);
    // A Canvas size first, anchored where the picture was.
    expect(tools(photo)[0]).toBe(CANVAS_TOOL);
    expect(valuesOfStep(photo, CANVAS_TOOL)).toMatchObject({
      width: 2200,
      height: 600,
      anchor: 'top-left',
    });
    expect(canvasSize(photo, CARD)).toEqual({ width: 2200, height: 600 });
    const text = photo.steps.find((step) => step.id === id);
    const placement = text?.values.placement as Record<string, number>;
    expect(placement.x).toBeCloseTo((0.1 * 1050) / 2200);
    expect(placement.width).toBeCloseTo((0.5 * 1050) / 2200);
    expect(placement.y).toBeCloseTo(0.2);
    expect(placement.height).toBeCloseTo(0.25);
  });

  it('grows the same canvas for the next page, whatever was last drawn', () => {
    const two = after(EMPTY, addArtboard(EMPTY, CARD));
    // The frame given is stale (the canvas grew but was not drawn yet).
    const three = after(two, addArtboard(two, CARD, { height: 800 }));
    expect(three.steps.filter((s) => s.toolId === CANVAS_TOOL)).toHaveLength(1);
    expect(canvasSize(three, CARD)).toEqual({ width: 3350, height: 800 });
    expect(artboardsOf(three)?.boards.at(-1)).toEqual({
      name: 'Artboard 3',
      x: 2300,
      y: 0,
      width: 1050,
      height: 800,
    });
  });

  it('starts a new row when the canvas would grow too wide', () => {
    const wide = { width: 9000, height: 500 };
    const photo = after(EMPTY, addArtboard(EMPTY, wide, { gap: 0 }));
    expect(artboardsOf(photo)?.boards.at(-1)).toMatchObject({ x: 0, y: 500 });
  });

  it('removes, renames and moves pages by name or place', () => {
    const photo = after(EMPTY, addArtboard(EMPTY, CARD));
    const renamed = after(
      photo,
      editArtboard(photo, 'Artboard 2', { name: 'Back', y: 10 }),
    );
    expect(artboardsOf(renamed)?.boards[1]).toMatchObject({
      name: 'Back',
      y: 10,
    });
    const removed = removeArtboard(renamed, 0);
    expect(removed?.result.name).toBe('Artboard 1');
    expect(artboardsOf(after(renamed, removed))?.boards).toHaveLength(1);
    expect(removeArtboard(renamed, 'Nope')).toBeNull();
    expect(editArtboard(renamed, 5, { name: 'X' })).toBeNull();
  });

  it('holds 1000 pages, as Illustrator does, added one by one and listed', () => {
    const page = { width: 100, height: 100 };
    let photo = EMPTY;
    const started = performance.now();
    for (let n = 1; n < MAX_ARTBOARDS; n++) {
      photo = after(photo, addArtboard(photo, page, { gap: 10 }));
    }
    const boards = artboardsOf(photo)?.boards ?? [];
    expect(MAX_ARTBOARDS).toBe(1000);
    expect(boards).toHaveLength(1000);
    expect(new Set(boards.map((board) => board.name)).size).toBe(1000);
    expect(boards.at(-1)?.name).toBe('Artboard 1000');
    // Rows under each other on the canvas, none overlapping.
    expect(canvasSize(photo, page).width).toBeLessThanOrEqual(16384);
    expect(artboardAt(boards, { ...boards[999], width: 1, height: 1 })).toBe(
      999,
    );
    // The 1001st does not fit; changing one still does.
    expect(addArtboard(photo, page)).toBeNull();
    expect(
      after(photo, editArtboard(photo, 999, { name: 'Last' })).steps,
    ).toHaveLength(photo.steps.length);
    // Each add reads every page once: no work that grows with pages².
    expect(performance.now() - started).toBeLessThan(20_000);
    // A thousand edits: past Vitest's 5 s on a busy machine, held to the
    // bound above instead.
  }, 30_000);

  it('lays out an N-page document in rows', () => {
    const { size, boards } = artboardGrid({ width: 1080, height: 1350 }, 3);
    expect(size).toEqual({ width: 3440, height: 1350 });
    expect(boards.map((board) => board.x)).toEqual([0, 1180, 2360]);
    const many = artboardGrid({ width: 1080, height: 1080 }, 20, 20);
    expect(many.size.width).toBeLessThanOrEqual(16384);
    expect(many.boards.at(-1)?.y).toBe(1100);
    const most = artboardGrid({ width: 100, height: 100 }, MAX_ARTBOARDS, 10);
    expect(most.boards).toHaveLength(1000);
    expect(most.size.width).toBeLessThanOrEqual(16384);
  });

  it('says which page a box is on', () => {
    const boards = [FRONT, { ...FRONT, name: 'Back', x: 1150 }];
    expect(artboardAt(boards, { x: 1000, y: 0, width: 400, height: 10 })).toBe(
      1,
    );
    expect(artboardAt(boards, { x: 1060, y: 0, width: 80, height: 10 })).toBe(
      -1,
    );
  });
});

describe('reframe', () => {
  const how = {
    from: { width: 1000, height: 500 },
    to: { width: 2000, height: 1000 },
    at: { x: 500, y: 0 },
  };

  it('keeps boxes, points, strokes and vector masks on their pixels', () => {
    expect(
      reframeValue(
        {
          type: 'rect',
          label: '',
          default: { x: 0, y: 0, width: 1, height: 1 },
        },
        { x: 0, y: 0, width: 1, height: 1 },
        how,
      ),
    ).toEqual({ x: 0.25, y: 0, width: 0.5, height: 0.5 });
    expect(
      reframeValue(
        { type: 'line', label: '', default: { x1: 0, y1: 0, x2: 0, y2: 0 } },
        { x1: 0, y1: 0, x2: 1, y2: 1 },
        how,
      ),
    ).toEqual({ x1: 0.25, y1: 0, x2: 0.75, y2: 0.5 });
    expect(
      reframeValue(
        { type: 'strokes', label: '', default: [] },
        [
          {
            erase: false,
            size: 10,
            points: [0, 0, 1, 1],
            from: { x: 1, y: 0 },
          },
        ],
        how,
      ),
    ).toEqual([
      {
        erase: false,
        size: 5,
        points: [0.25, 0, 0.75, 0.5],
        from: { x: 0.75, y: 0 },
      },
    ]);
    const path = [{ closed: true, points: [{ x: 1, y: 1 }] }];
    expect(
      reframeValue(
        { type: 'path', label: '', default: [], whole: true },
        path,
        how,
      ),
    ).toEqual([{ closed: true, points: [{ x: 0.75, y: 0.5 }] }]);
    // A Live Paint's points stay in its box; its edges' widths keep their pixels.
    expect(
      reframeValue(
        { type: 'paints', label: '', default: [], edges: true },
        [{ x: 0.5, y: 0.5, color: '#000000', width: 2 }],
        how,
      ),
    ).toEqual([{ x: 0.5, y: 0.5, color: '#000000', width: 1 }]);
    // A layer's transform of the whole picture: untouched stays whole; a
    // moved one keeps its move in pixels.
    const frame = {
      type: 'transform' as const,
      label: '',
      default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
      frame: true,
    };
    expect(
      reframeValue(
        frame,
        { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        how,
      ),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1, rotation: 0 });
    // Moved 100 px right and halved: still 100 px right of where the
    // picture now starts (500 px in), half its size.
    expect(
      reframeValue(
        frame,
        { x: 0.1, y: 0, width: 0.5, height: 1, rotation: 0 },
        how,
      ),
    ).toEqual({ x: 0.175, y: 0, width: 0.5, height: 1, rotation: 0 });
    // Field Blur's pins stay on their pixels, their blur as it was.
    expect(
      reframeValue(
        { type: 'pins', label: '', default: [] },
        [{ x: 1, y: 1, blur: 40 }],
        how,
      ),
    ).toEqual([{ x: 0.75, y: 0.5, blur: 40 }]);
    // A path in its own box stays.
    expect(
      reframeValue({ type: 'path', label: '', default: [] }, path, how),
    ).toBe(path);
  });

  it('keeps lengths given as a share of a side', () => {
    const number = (of?: 'short' | 'long' | 'width') => ({
      type: 'number' as const,
      label: '',
      default: 0,
      min: 0,
      max: 100,
      ...(of ? { of } : {}),
    });
    expect(reframeValue(number('short'), 10, how)).toBe(5);
    expect(reframeValue(number('width'), 10, how)).toBe(5);
    expect(reframeValue(number(), 10, how)).toBe(10);
  });

  it('writes a layer’s new places through its form, and only what shows', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        strokeWidth: 2,
        mask: 'rect',
      },
    });
    const step = photo.steps.find((each) => each.id === id);
    if (!step) throw new Error('no shape');
    const moved = reframeStep(step, how);
    expect(moved.values.placement).toMatchObject({
      x: 0.25,
      width: 0.5,
      height: 0.5,
    });
    expect(moved.values.strokeWidth).toBe(1);
    expect(moved.values.maskArea).toEqual({
      x: 0.375,
      y: 0.125,
      width: 0.25,
      height: 0.25,
    });
    // The brush strokes of a mask it doesn't use stay as they were.
    expect(moved.values.maskStrokes).toEqual(step.values.maskStrokes);
    expect(moved.overrides).toBeUndefined();
  });
});

describe('canvas size', () => {
  const PHOTO = { width: 1000, height: 500 };

  it('grows the canvas around the picture at its anchor, the layers kept on their pixels', () => {
    const { photo: start, id } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
      },
    });
    const edit = resizeCanvas(start, PHOTO, { width: 2000, height: 1000 });
    expect(edit?.result).toEqual({ width: 2000, height: 1000 });
    const photo = after(start, edit);
    expect(tools(photo)[0]).toBe(CANVAS_TOOL);
    expect(valuesOfStep(photo, CANVAS_TOOL)).toMatchObject({
      width: 2000,
      height: 1000,
      anchor: 'center',
      color: '#ffffff',
    });
    // The picture sits in the middle, and the shape still covers it.
    const shape = photo.steps.find((step) => step.id === id);
    expect(shape?.values.placement).toMatchObject({
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
    });
  });

  it('says what was asked when it is past a canvas’s largest', () => {
    const edit = resizeCanvas(EMPTY, PHOTO, { width: 20000, height: 900 });
    expect(edit?.result).toEqual({
      width: 16384,
      height: 900,
      asked: { width: 20000, height: 900 },
    });
    expect(canvasSize(after(EMPTY, edit), PHOTO)).toEqual({
      width: 16384,
      height: 900,
    });
  });

  it('changes the same Canvas size again rather than adding one', () => {
    const once = after(
      EMPTY,
      resizeCanvas(EMPTY, PHOTO, {
        width: 1200,
        height: 500,
        anchor: 'left',
        color: 'transparent',
      }),
    );
    const twice = after(
      once,
      resizeCanvas(once, PHOTO, { width: 1500, height: 600, anchor: 'left' }),
    );
    expect(tools(twice)).toEqual([CANVAS_TOOL]);
    expect(canvasSize(twice, PHOTO)).toEqual({ width: 1500, height: 600 });
    expect(valuesOfStep(twice, CANVAS_TOOL)).toMatchObject({
      anchor: 'left',
      color: 'transparent',
    });
    // From another side, too: the step says where the picture is then. It
    // was at the left, 100 px down the middle.
    const place = (doc: PhotoDocument) => {
      const { width, height, anchor, shiftX, shiftY } = valuesOfStep(
        doc,
        CANVAS_TOOL,
      ) as { [key: string]: number } & { anchor: string };
      const share = anchorShare(anchor);
      return [
        (width - PHOTO.width) * share.x + shiftX,
        (height - PHOTO.height) * share.y + shiftY,
      ];
    };
    const before = place(twice);
    const other = after(
      twice,
      resizeCanvas(twice, PHOTO, {
        width: 1600,
        height: 900,
        anchor: 'bottom-right',
      }),
    );
    expect(tools(other)).toEqual([CANVAS_TOOL]);
    expect(place(other)).toEqual([before[0] + 100, before[1] + 300]);
    // Another color is another step.
    const colored = after(
      other,
      resizeCanvas(other, PHOTO, {
        width: 1700,
        height: 900,
        color: '#ff0000',
      }),
    );
    expect(tools(colored)).toEqual([CANVAS_TOOL, CANVAS_TOOL]);
  });

  it('moves the artboards and the selected area with the picture', () => {
    const paged = after(
      EMPTY,
      setArtboards(EMPTY, [{ name: 'Page', x: 0, y: 0, ...PHOTO }]),
    );
    const area = {
      parts: [
        {
          op: 'add' as const,
          shape: {
            kind: 'rect' as const,
            rect: { x: 0, y: 0, width: 1, height: 1 },
          },
        },
      ],
      feather: 4,
      invert: false,
    };
    const edit = resizeCanvas({ ...paged, area }, PHOTO, {
      width: 1000,
      height: 1000,
      anchor: 'bottom',
    });
    expect(artboardsOf(after(paged, edit))?.boards).toEqual([
      { name: 'Page', x: 0, y: 500, width: 1000, height: 500 },
    ]);
    expect(edit?.area?.parts[0].shape).toEqual({
      kind: 'rect',
      rect: { x: 0, y: 0.5, width: 1, height: 0.5 },
    });
    expect(edit?.area?.feather).toBe(2);
  });

  it('does nothing at the same size or an anchor it doesn’t know', () => {
    expect(resizeCanvas(EMPTY, PHOTO, PHOTO)).toBeNull();
    expect(
      resizeCanvas(EMPTY, PHOTO, { width: 10, height: 10, anchor: 'middle' }),
    ).toBeNull();
  });

  it('keeps a face’s points and a lasso on their pixels', () => {
    const how = {
      from: { width: 100, height: 100 },
      to: { width: 200, height: 100 },
      at: { x: 100, y: 0 },
    };
    expect(
      reframeValue(
        { type: 'landmarks', label: '', default: [], count: 2 },
        [0, 0, 1, 0.5],
        how,
      ),
    ).toEqual([0.5, 0, 1, 0.5]);
    const moved = reframeArea(
      {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'lasso',
              path: [{ closed: true, points: [{ x: 0, y: 1 }] }],
            },
          },
        ],
        feather: 0,
        invert: true,
      },
      how,
    );
    expect(moved.parts[0].shape).toEqual({
      kind: 'lasso',
      path: [{ closed: true, points: [{ x: 0.5, y: 1 }] }],
    });
    expect(moved.invert).toBe(true);
  });

  it('keeps Colorize’s focal points on their pixels, a gradient’s in its box', () => {
    const how = {
      from: { width: 100, height: 100 },
      to: { width: 200, height: 200 },
      at: { x: 100, y: 100 },
    };
    const points = [{ x: 0, y: 1, color: '#ff0000', spread: 40 }];
    expect(
      reframeValue(
        { type: 'colorPoints', label: '', default: [], whole: true },
        points,
        how,
      ),
    ).toEqual([{ x: 0.5, y: 1, color: '#ff0000', spread: 20 }]);
    expect(
      reframeValue(
        { type: 'colorPoints', label: '', default: [] },
        points,
        how,
      ),
    ).toBe(points);
  });

  it('keeps the box a change is made within on its pixels', () => {
    const moved = reframeArea(
      {
        parts: [{ op: 'add', shape: { kind: 'sky' } }],
        feather: 0,
        invert: false,
        modify: [
          {
            kind: 'refine',
            radius: 1,
            smooth: 0,
            contrast: 0,
            shift: 0,
            within: { x: 0, y: 0, width: 0.5, height: 0.5 },
          },
        ],
      },
      {
        from: { width: 100, height: 100 },
        to: { width: 200, height: 100 },
        at: { x: 100, y: 0 },
      },
    );
    expect(moved.modify?.[0].within).toEqual({
      x: 0.5,
      y: 0,
      width: 0.25,
      height: 0.5,
    });
  });

  it('keeps an object’s box and strokes on their pixels', () => {
    const moved = reframeArea(
      {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'object',
              rect: { x: 0, y: 0.2, width: 0.5, height: 0.5 },
              strokes: [{ points: [0, 0.5, 1, 0.5], size: 10, erase: false }],
            },
          },
        ],
        feather: 0,
        invert: false,
      },
      {
        from: { width: 100, height: 100 },
        to: { width: 200, height: 100 },
        at: { x: 100, y: 0 },
      },
    );
    expect(moved.parts[0].shape).toMatchObject({
      kind: 'object',
      rect: { x: 0.5, y: 0.2, width: 0.25, height: 0.5 },
      strokes: [{ points: [0.5, 0.5, 1, 0.5] }],
    });
  });
});
