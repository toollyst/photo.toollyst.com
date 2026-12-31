import {
  isLivePaintStep,
  livePaintLines,
  livePaintOf,
  losesInLivePaint,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import {
  boxToImage,
  edgeAt,
  faceAt,
  hasLivePaintGraph,
  imageToBox,
  type LivePaintLayout,
  livePaintDrawing,
  livePaintLayout,
  mapPath,
  type PathXY,
  type Placement,
  renderEngine,
  type Size,
} from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useBucket } from './bucket';

/** What is painted: a live paint there is, or the lines one is made of at the first press. */
export type Canvas = {
  /** The live paint. */
  stepId?: string;
  /** The lines. */
  ids?: readonly string[];
  /** One of them is drawn as an edge can't be. */
  loses: boolean;
};

/**
 * What a press would paint: the live paint selected, or the shapes and paths
 * of a layer or picked together. One line alone (the last drawn) is painted
 * with every other that shows, what is painted already among them; with
 * nothing selected it is the one live paint there is, or every line. Null
 * when there is no line at all.
 */
export function canvasOf(
  photo: Photo | undefined,
  picked: readonly string[],
): Canvas | null {
  if (!photo) return null;
  const frame = layerFrame(photo);
  const { selection, steps } = photo;
  const chosen =
    picked.length > 1
      ? picked
      : selection.kind === 'step'
        ? [selection.stepId]
        : selection.kind === 'group'
          ? [selection.groupId]
          : [];
  const of = (ids: readonly string[]): Canvas | null => {
    const lives = steps.filter(
      (step) =>
        isLivePaintStep(step) &&
        (ids.includes(step.id) || ids.includes(step.groupId ?? '')),
    );
    if (ids.length === 1 && lives.length === 1)
      return { stepId: lives[0].id, loses: false };
    return livePaintLines(photo, ids, frame)
      ? { ids, loses: ids.some((id) => loses(photo, id)) }
      : null;
  };
  const own = chosen.length ? of(chosen) : null;
  const all = steps.map(({ id }) => id);
  if (own && !own.stepId && isOneLine(chosen, steps)) return of(all);
  if (own) return own;
  const lives = steps.filter(isLivePaintStep);
  if (lives.length === 1) return { stepId: lives[0].id, loses: false };
  return of(all);
}

/** Whether it is one shape or path alone. */
const isOneLine = (ids: readonly string[], steps: Photo['steps']) =>
  ids.length === 1 && steps.some(({ id }) => id === ids[0]);

/** Whether a layer, or one on it, is drawn as an edge can't be. */
const loses = (photo: Photo, id: string) =>
  photo.steps.some(
    (step) =>
      (step.id === id || step.groupId === id) &&
      losesInLivePaint(photo, step.id),
  );

/** The spaces and lines of what is painted, on the photo. */
export type Seen = {
  canvas: Canvas;
  layout: LivePaintLayout;
  frame: Size;
  /** The space, or the line, at a place of the photo (pixels); -1: none. */
  spaceAt: (at: XY) => number;
  lineAt: (at: XY, reach: number) => number;
  /** Its outline as an SVG path, in the photo's pixels. */
  spaceD: (index: number) => string;
  lineD: (index: number) => string;
  /** A place well on it, 0–1 of the photo: what the edit is told it by. */
  spaceIn: (index: number) => XY;
  lineIn: (index: number) => XY;
  /** The gaps closed. */
  gapsD: string;
};

function seenOf(
  canvas: Canvas,
  props: { placement: Placement } & Record<string, unknown>,
  frame: Size,
): Seen {
  const layout = livePaintLayout(props, frame);
  const { graph, toBox, toGraph } = layout;
  const share = (at: PathXY) => boxToImage(toBox(at), props.placement, frame);
  const onPhoto = (at: PathXY) => {
    const { x, y } = share(at);
    return { x: x * frame.width, y: y * frame.height };
  };
  const inGraph = ({ x, y }: XY) =>
    toGraph(
      imageToBox(
        { x: x / frame.width, y: y / frame.height },
        props.placement,
        frame,
      ),
    );
  const outline = (path: Parameters<typeof mapPath>[0]) =>
    pathD(mapPath(path, onPhoto));
  return {
    canvas,
    layout,
    frame,
    spaceAt: (at) => faceAt(graph, inGraph(at)),
    lineAt: (at, reach) => edgeAt(graph, inGraph(at), reach / layout.short),
    spaceD: (index) => outline(graph.faces[index]?.path ?? []),
    lineD: (index) => {
      const edge = graph.edges[index];
      return edge ? outline([edge.path]) : '';
    },
    spaceIn: (index) => share(graph.faces[index].inside),
    lineIn: (index) => share(graph.edges[index].mid),
    gapsD: graph.gaps
      .map(([a, b]) => {
        const [from, to] = [onPhoto(a), onPhoto(b)];
        return `M${from.x} ${from.y}L${to.x} ${to.y}`;
      })
      .join(''),
  };
}

const NONE: readonly string[] = [];

/** What there is to paint now, and its spaces once they are worked out: apart from the window, and only when the lines or the gap are others. */
export function useCanvas(photoId: string): {
  canvas: Canvas | null;
  seen: Seen | null;
} {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const picked = usePicked((s) => (s.photoId === photoId ? s.ids : NONE));
  const gap = useBucket((s) => s.gap);
  const made = useMemo(() => {
    const canvas = canvasOf(photo, picked);
    if (!photo || !canvas) return null;
    const frame = layerFrame(photo);
    const props = canvas.stepId
      ? livePaintOf(photo, canvas.stepId)?.props
      : livePaintLines(photo, canvas.ids ?? [], frame, gap);
    return props
      ? {
          canvas,
          frame,
          props: props as { placement: Placement } & Record<string, unknown>,
          drawing: livePaintDrawing(props, frame),
        }
      : null;
  }, [photo, picked, gap]);
  /** The drawing whose spaces came last. */
  const [found, setFound] = useState<unknown>(null);
  const drawing = made?.drawing;
  useEffect(() => {
    if (!drawing || hasLivePaintGraph(drawing)) return;
    const stop = new AbortController();
    renderEngine.faces(drawing, stop.signal).then(
      () => setFound(drawing),
      () => {},
    );
    return () => stop.abort();
  }, [drawing]);
  if (!made) return { canvas: null, seen: null };
  return {
    canvas: made.canvas,
    seen:
      found === made.drawing || hasLivePaintGraph(made.drawing)
        ? seenOf(made.canvas, made.props, made.frame)
        : null,
  };
}
