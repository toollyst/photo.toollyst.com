import {
  EDGE_REACH,
  type LivePaintMark,
  livePaintLayout,
  type PathData,
  paintedFaces,
  strokedEdges,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  editPathPoints,
  expandLivePaint,
  LIVE_PAINT_TOOL,
  livePaintOf,
  makeLivePaint,
  type PhotoDocument,
  paintFace,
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
