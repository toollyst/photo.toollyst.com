import {
  EDGE_REACH,
  faceAt,
  faceMarks,
  imageToBox,
  type LivePaintMark,
  livePaintLayout,
  type PathData,
  type Placement,
  paintedFaces,
  strokedEdges,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  editPathPoints,
  expandLivePaint,
  LIVE_PAINT_TOOL,
  layerName,
  livePaintLines,
  livePaintOf,
  losesInLivePaint,
  makeLivePaint,
  type PhotoDocument,
  paintFace,
  pathOnPicture,
  putPathOnPicture,
  releaseLivePaint,
  setLivePaintGap,
  strokeEdge,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };
const PATH_TOOL = 'layer:path';

const box = (x: number, y: number, size: number) => ({
  x,
  y,
  width: size,
  height: size,
  rotation: 0,
});

/** A red square under a blue one outlined green, overlapping. */
function squares() {
  const red = layered(EMPTY, 'layer:shape', {
    values: { shape: 'rect', fill: '#ff0000', placement: box(0.1, 0.1, 0.4) },
  });
  const blue = layered(red.photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#0000ff',
      strokeWidth: 1,
      stroke: '#00ff00',
      placement: box(0.3, 0.3, 0.4),
    },
  });
  return { photo: blue.photo, ids: [red.id, blue.id] };
}

/** What a Live Paint shows: each face's color, and its edges' strokes. */
function shown(photo: PhotoDocument, id: string) {
  const props = livePaintOf(photo, id)?.props;
  if (!props) throw new Error('no live paint');
  const layout = livePaintLayout(props, FRAME);
  const inGraph = (marks: LivePaintMark[]) =>
    marks.map((mark) => ({ ...mark, ...layout.toGraph(mark) }));
  const colors = paintedFaces(
    layout.graph,
    inGraph(props.fills as LivePaintMark[]),
  );
  return {
    faces: layout.graph.faces.length,
    colors: [...colors.values()].sort(),
    strokes: strokedEdges(
      layout.graph,
      inGraph(props.edges as LivePaintMark[]),
      { color: String(props.edgeColor), width: Number(props.edgeWidth) },
      EDGE_REACH,
    ).map((stroke) => (stroke ? `${stroke.color} ${stroke.width}` : 'none')),
    props,
  };
}

function made() {
  const { photo, ids } = squares();
  const edit = makeLivePaint(photo, ids, FRAME);
  return { photo: after(photo, edit), id: edit?.result as string };
}

describe('Make Live Paint', () => {
  it('makes the shapes one Live Paint, its faces in their fills, its edges in their strokes', () => {
    const { photo, id } = made();
    expect(photo.steps.map((step) => step.toolId)).toContain(LIVE_PAINT_TOOL);
    expect(
      photo.steps.filter((step) => step.toolId === 'layer:shape'),
    ).toHaveLength(0);
    const { faces, colors, strokes } = shown(photo, id);
    expect(faces).toBe(3);
    // The red one alone; where they overlap and the blue one alone, blue on top.
    expect(colors).toEqual(['#0000ff', '#0000ff', '#ff0000']);
    // The blue square's two halves green, the red one's none.
    expect(strokes.sort()).toEqual(['#00ff00 1', '#00ff00 1', 'none', 'none']);
    expect(photo.selection).toEqual({ kind: 'step', stepId: id });
  });

  it('merges a Live Paint with more shapes, what it painted kept', () => {
    const { photo, id } = made();
    const green = after(
      photo,
      paintFace(photo, id, { at: { x: 0.4, y: 0.4 }, color: '#00ff00' }, FRAME),
    );
    const line = layered(green, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#ffff00',
        placement: box(0.75, 0.05, 0.2),
      },
    });
    const edit = makeLivePaint(line.photo, [id, line.id], FRAME);
    const merged = after(line.photo, edit);
    const { faces, colors } = shown(merged, edit?.result as string);
    // The three faces as they were, and the new square's.
    expect(faces).toBe(4);
    expect(colors).toEqual(['#0000ff', '#00ff00', '#ff0000', '#ffff00']);
    expect(livePaintOf(merged, id)).toBeNull();
  });

  it('takes nothing without an outline', () => {
    expect(makeLivePaint(EMPTY, ['nothing'], FRAME)).toBeNull();
  });
});

describe('the Live Paint Bucket', () => {
  it('fills a face by a point on the picture, and empties it', () => {
    const { photo, id } = made();
    const green = after(
      photo,
      paintFace(photo, id, { at: { x: 0.2, y: 0.2 }, color: '#00ff00' }, FRAME),
    );
    expect(shown(green, id).colors).toEqual(['#0000ff', '#0000ff', '#00ff00']);
    expect(shown(green, id).props.fills).toHaveLength(3);
    const emptied = after(
      green,
      paintFace(green, id, { at: { x: 0.2, y: 0.2 }, color: null }, FRAME),
    );
    expect(shown(emptied, id).colors).toEqual(['#0000ff', '#0000ff']);
    // The same color again, or no face there: nothing to do.
    expect(
      paintFace(green, id, { at: { x: 0.2, y: 0.2 }, color: '#00ff00' }, FRAME),
    ).toBeNull();
    expect(
      paintFace(photo, id, { at: { x: 0.9, y: 0.9 }, color: '#00ff00' }, FRAME),
    ).toBeNull();
  });

  it('strokes an edge or hides it', () => {
    const { photo, id } = made();
    // On the red square's top side.
    const red = after(
      photo,
      strokeEdge(
        photo,
        id,
        { at: { x: 0.3, y: 0.1 }, color: '#ff00ff', width: 2 },
        FRAME,
      ),
    );
    expect(shown(red, id).strokes).toContain('#ff00ff 2');
    // On the blue square's bottom side: hidden.
    const hidden = after(
      red,
      strokeEdge(red, id, { at: { x: 0.5, y: 0.7 }, width: 0 }, FRAME),
    );
    expect(
      shown(hidden, id).strokes.filter((stroke) => stroke === '#00ff00 1'),
    ).toHaveLength(1);
    expect(
      strokeEdge(photo, id, { at: { x: 0.95, y: 0.95 }, width: 1 }, FRAME),
    ).toBeNull();
  });

  it('keeps the faces’ colors when the paths move', () => {
    const { photo, id } = made();
    const props = shown(photo, id).props;
    // The blue square's path moved a little right and down.
    const path = (props.path as PathData).map((subpath, i) =>
      i === 1
        ? {
            ...subpath,
            points: subpath.points.map((p) => ({
              x: p.x + 0.05,
              y: p.y + 0.05,
            })),
          }
        : subpath,
    );
    const moved: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id ? { ...step, values: { ...step.values, path } } : step,
      ),
    };
    expect(shown(moved, id).colors).toEqual(['#0000ff', '#0000ff', '#ff0000']);
  });
});

describe('a face filled with a gradient or a pattern', () => {
  const SUNSET = { fillStyle: 'gradient', fillEnd: '#0000ff', fillAngle: 45 };
  const at = { x: 0.2, y: 0.2 };

  function made() {
    const { photo, ids } = squares();
    const edit = makeLivePaint(photo, ids, FRAME);
    if (!edit) throw new Error('no live paint');
    return { photo: after(photo, edit), id: edit.result };
  }
  const fillAt = (photo: PhotoDocument, id: string, place = at) => {
    const props = livePaintOf(photo, id)?.props;
    if (!props) throw new Error('no live paint');
    const { graph, toGraph } = livePaintLayout(props, FRAME);
    const marks = (props.fills as LivePaintMark[]).map((mark) => ({
      ...mark,
      ...toGraph(mark),
    }));
    const point = toGraph(
      imageToBox(place, props.placement as Placement, FRAME),
    );
    const mark = faceMarks(graph, marks).get(faceAt(graph, point));
    return mark && { color: mark.color, fill: mark.fill };
  };

  it('is poured, poured over and emptied, each one undo; the same again is none', () => {
    const { photo, id } = made();
    const poured = after(
      photo,
      paintFace(photo, id, { at, color: '#ffff00', fill: SUNSET }, FRAME),
    );
    expect(fillAt(poured, id)).toEqual({ color: '#ffff00', fill: SUNSET });
    // The rest as they were.
    expect(fillAt(poured, id, { x: 0.6, y: 0.6 })).toEqual({
      color: '#0000ff',
      fill: undefined,
    });
    expect(
      paintFace(poured, id, { at, color: '#ffff00', fill: SUNSET }, FRAME),
    ).toBeNull();
    // The same color, plain: another paint.
    const plain = after(
      poured,
      paintFace(poured, id, { at, color: '#ffff00' }, FRAME),
    );
    expect(fillAt(plain, id)).toEqual({ color: '#ffff00', fill: undefined });
    const empty = after(
      poured,
      paintFace(poured, id, { at, color: null }, FRAME),
    );
    expect(fillAt(empty, id)).toBeUndefined();
  });

  it('is a shape’s own when it is made one, and a path’s again when it is taken apart', () => {
    const dotted = {
      fillStyle: 'pattern',
      fillPattern: 'dots',
      fillPatternBackground: '#112233',
    };
    const { photo, id: shape } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#ff0000',
        ...dotted,
        placement: box(0.1, 0.1, 0.4),
      },
    });
    const edit = makeLivePaint(photo, [shape], FRAME);
    if (!edit) throw new Error('no live paint');
    const live = after(photo, edit);
    const kept = fillAt(live, edit.result);
    expect(kept).toMatchObject({
      color: '#ff0000',
      fill: { fillStyle: 'pattern' },
    });
    const apart = expandLivePaint(live, edit.result, FRAME);
    const path = after(live, apart).steps.find(
      ({ id }) => id === apart?.result[0],
    );
    expect(path?.values).toMatchObject({ fill: '#ff0000', ...kept?.fill });
  });
});

describe('its paths, point by point', () => {
  it('edits a Live Paint’s points as a path’s, its faces keeping their colors', () => {
    const { photo, id } = made();
    const edit = editPathPoints(photo, id, {
      action: 'add_point',
      subpath: 0,
      segment: 0,
      t: 0.5,
    });
    const more = after(photo, edit);
    const path = shown(more, id).props.path as PathData;
    expect(path[0].points).toHaveLength(5);
    expect(shown(more, id).colors).toEqual(['#0000ff', '#0000ff', '#ff0000']);
  });
});

describe('Gap options, Expand and Release', () => {
  it('sets the gap by size', () => {
    const { photo, id } = made();
    const set = after(photo, setLivePaintGap(photo, id, 'medium'));
    expect(shown(set, id).props.gap).toBe(1);
    expect(setLivePaintGap(set, id, 1)).toBeNull();
  });

  it('expands into a filled path a face and a stroked path an edge', () => {
    const { photo, id } = made();
    const edit = expandLivePaint(photo, id, FRAME);
    const expanded = after(photo, edit);
    expect(edit?.result).toHaveLength(5);
    expect(livePaintOf(expanded, id)).toBeNull();
    const paths = expanded.steps.filter((step) => step.toolId === PATH_TOOL);
    expect(paths.map((step) => step.values.fill).sort()).toEqual([
      '#0000ff',
      '#0000ff',
      '#ff0000',
      'transparent',
      'transparent',
    ]);
    expect(
      paths.filter((step) => step.values.stroke === '#00ff00'),
    ).toHaveLength(2);
  });

  it('releases the paths, outlined and not filled', () => {
    const { photo, id } = made();
    const edit = releaseLivePaint(photo, id, FRAME);
    const released = after(photo, edit);
    expect(edit?.result).toHaveLength(2);
    const paths = released.steps.filter((step) => step.toolId === PATH_TOOL);
    expect(paths.map((step) => step.values.fill)).toEqual([
      'transparent',
      'transparent',
    ]);
    // Where the squares were.
    const placements = paths.map(
      (step) => step.values.placement as { x: number; width: number },
    );
    expect(placements[0].x).toBeCloseTo(0.1, 3);
    expect(placements[0].width).toBeCloseTo(0.4, 3);
    expect(placements[1].x).toBeCloseTo(0.3, 3);
  });
});

describe('makeLivePaint with the lines kept', () => {
  /** What is drawn, the layers it is on aside. */
  const drawn = (photo: PhotoDocument) =>
    photo.steps
      .filter(({ toolId }) => toolId !== 'layer:board')
      .map(({ id }) => id);

  it('goes right under the lowest, takes their fills, and leaves the lines the layers they are', () => {
    const { photo, ids } = squares();
    const { photo: over, id: title } = layered(photo, 'layer:text', {
      values: { text: 'over' },
    });
    const edit = makeLivePaint(over, ids, FRAME, { keep: true });
    const made = after(over, edit);
    const id = edit?.result as string;
    expect(drawn(made)).toEqual([id, ...ids, title]);
    // On a layer of its own: a line moved leaves it.
    const groups = made.steps
      .filter((step) => [id, ids[0]].includes(step.id))
      .map(({ groupId }) => groupId);
    expect(new Set(groups).size).toBe(2);
    const now = shown(made, id);
    expect(now.colors).toEqual(['#0000ff', '#0000ff', '#ff0000']);
    expect(new Set(now.strokes)).toEqual(new Set(['none']));
    const line = made.steps.find((step) => step.id === ids[1]);
    expect(line?.values).toMatchObject({
      fill: 'transparent',
      stroke: '#00ff00',
      strokeWidth: 1,
    });

    // One more line over what is painted: the paint is made anew, where it was, with that line.
    const more = layered(made, 'layer:path', {
      values: {
        path: [
          {
            closed: false,
            points: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          },
        ],
        placement: box(0.1, 0.1, 0.4),
        fill: 'transparent',
        strokeWidth: 1,
      },
    });
    const again = makeLivePaint(more.photo, [id, more.id], FRAME, {
      keep: true,
    });
    const both = after(more.photo, again);
    expect(drawn(both)).toEqual([again?.result, ...ids, title, more.id]);
    const { faces, colors } = shown(both, again?.result ?? '');
    expect(faces).toBeGreaterThan(now.faces);
    expect(new Set(colors)).toEqual(new Set(['#0000ff', '#ff0000']));
  });

  it('keeps every color between the lines it was painted between as they are edited by hand', () => {
    // A square with a line down its middle, a color on each side.
    const square = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: 'transparent',
        strokeWidth: 1,
        placement: box(0.2, 0.2, 0.6),
      },
    });
    const line = layered(square.photo, 'layer:path', {
      values: {
        path: [
          {
            closed: false,
            points: [
              { x: 0.5, y: 0 },
              { x: 0.5, y: 1 },
            ],
          },
        ],
        placement: box(0.15, 0.15, 0.7),
        fill: 'transparent',
        strokeWidth: 1,
      },
    });
    const edit = makeLivePaint(line.photo, [square.id, line.id], FRAME);
    const id = edit?.result ?? '';
    let photo = after(line.photo, edit);
    const sides = [
      { at: { x: 0.35, y: 0.5 }, color: '#112233' },
      { at: { x: 0.65, y: 0.5 }, color: '#445566' },
    ];
    for (const side of sides)
      photo = after(photo, paintFace(photo, id, side, FRAME));
    photo = after(
      photo,
      strokeEdge(
        photo,
        id,
        { at: { x: 0.5, y: 0.5 }, color: '#ff0000' },
        FRAME,
      ),
    );

    // The line goes past where the left color was put, and out at the top: the box grows.
    const path = pathOnPicture(photo, id, FRAME, true);
    const moved = path?.map((subpath, i) =>
      i === 0
        ? subpath
        : {
            ...subpath,
            points: subpath.points.map(({ x, y }, k) => ({
              x: x - 200,
              y: k ? y : y - 100,
            })),
          },
    );
    photo = after(photo, putPathOnPicture(photo, id, moved ?? [], FRAME));
    const now = pathOnPicture(photo, id, FRAME, true);
    expect(now?.[1].points[0].x).toBeCloseTo(300, 1);
    expect(now?.[1].points[0].y).toBeCloseTo(50, 1);
    const colorAt = (x: number, y: number) => {
      const props = livePaintOf(photo, id)?.props ?? {};
      const layout = livePaintLayout(props, FRAME);
      const placement = props.placement as Placement;
      const marks = (props.fills as LivePaintMark[]).map((mark) => ({
        ...mark,
        ...layout.toGraph(mark),
      }));
      return paintedFaces(layout.graph, marks).get(
        faceAt(
          layout.graph,
          layout.toGraph(imageToBox({ x, y }, placement, FRAME)),
        ),
      );
    };
    expect(colorAt(0.25, 0.5)).toBe('#112233');
    expect(colorAt(0.35, 0.5)).toBe('#445566');
    expect(
      shown(photo, id).strokes.filter((stroke) => stroke.startsWith('#ff0000')),
    ).toHaveLength(1);
    // Any other layer's points are what they were.
    expect(pathOnPicture(photo, id, FRAME)).toBeNull();
  });

  it('gives the layer its name, unless it has one of its own', () => {
    const { photo, ids } = squares();
    const named = (edit: ReturnType<typeof makeLivePaint>, from = photo) => {
      const made = after(from, edit);
      const step = made.steps.find(({ id }) => id === edit?.result);
      return step && layerName(made, step);
    };
    expect(named(makeLivePaint(photo, ids, FRAME))).toBe('Live paint');
    const groupId = photo.steps.find(({ id }) => id === ids[0])?.groupId ?? '';
    const own = {
      ...photo,
      groups: {
        ...photo.groups,
        [groupId]: { ...photo.groups[groupId], name: 'Logo' },
      },
    };
    expect(named(makeLivePaint(own, ids, FRAME), own)).toBe('Logo');
  });

  it('has the same lines before it is made as after', () => {
    const { photo, ids } = squares();
    const lines = livePaintLines(photo, ids, FRAME, 1);
    const edit = makeLivePaint(photo, ids, FRAME, { gap: 1 });
    expect(
      livePaintOf(after(photo, edit), edit?.result ?? '')?.props,
    ).toMatchObject(lines ?? {});
    expect(livePaintLines(EMPTY, [], FRAME)).toBeNull();
  });

  it('knows the lines an edge can’t be', () => {
    const loses = (values: Record<string, unknown>) => {
      const { photo, id } = layered(EMPTY, 'layer:shape', {
        values: { shape: 'rect', strokeWidth: 1, ...values },
      });
      return losesInLivePaint(photo, id);
    };
    expect(loses({})).toBe(false);
    expect(loses({ dash: 'dashed', strokeWidth: 0 })).toBe(false);
    for (const values of [
      { dash: 'dashed' },
      { widthProfile: 'lens' },
      { strokeGradient: 'along' },
      { brushType: 'calligraphic' },
      { effects: [{ type: 'roughen' }] },
      { appearance: [{ type: 'stroke' }] },
      { shape: 'line', strokeWidth: 0, arrowEnd: 'triangle' },
    ]) {
      expect(loses(values), JSON.stringify(values)).toBe(true);
    }
  });
});
