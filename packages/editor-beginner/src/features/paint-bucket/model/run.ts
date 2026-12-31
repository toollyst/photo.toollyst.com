import {
  chained,
  type Edit,
  livePaintOf,
  makeLivePaint,
  type PhotoDocument,
  paintFace,
  setLivePaintGap,
  strokeEdge,
} from '@photo/doc';
import { usePhotoStore, usePicked } from '@photo/editor';
import {
  EDGE_REACH,
  faceMarks,
  type LivePaintMark,
  livePaintLayout,
  strokedEdges,
} from '@photo/engine';

import { leaveInk } from '../../../shared/model/tools/ink';
import { type BucketWay, type Fill, useBucket } from './bucket';
import type { Canvas, Seen } from './canvas';

/** Whether lines not painted yet stay as they are drawn, by the person or by what they need. */
export const keepsLines = (canvas: Canvas) =>
  !canvas.stepId && (useBucket.getState().keep ?? canvas.loses);

/** The live paint a stroke of the bucket paints: made at its first press. */
export function painter(photoId: string, seen: Seen) {
  let stepId = seen.canvas.stepId ?? null;
  const { edit } = usePhotoStore.getState();
  return (way: BucketWay, index: number, color: string) => {
    const { width, gap, fill } = useBucket.getState();
    const at = way === 'line' ? seen.lineIn(index) : seen.spaceIn(index);
    const paint = (now: PhotoDocument, id: string) =>
      way === 'line'
        ? strokeEdge(now, id, { at, color, width }, seen.frame)
        : paintFace(
            now,
            id,
            { at, color: way === 'clear' ? null : color, fill },
            seen.frame,
          );
    const ink =
      way === 'space' && !fill
        ? leaveInk(photoId, {
            d: seen.spaceD(index),
            fill: color,
            under: true,
          })
        : null;
    // Seen at the size of the screen first, and one after another as they come.
    const seenFirst = <T>(made: Edit<T> | null) =>
      made && { ...made, live: true };
    edit(photoId, (now) => {
      const id = stepId;
      if (id) return seenFirst(paint(now, id));
      const made = makeLivePaint(now, seen.canvas.ids ?? [], seen.frame, {
        keep: keepsLines(seen.canvas),
        gap,
      });
      if (!made) return null;
      stepId = made.result;
      // What is painted from here on is that, not the lines picked together.
      usePicked.getState().clear();
      return seenFirst(
        chained(now, [() => made, (then) => paint(then, made.result)]),
      );
    });
    ink?.made();
  };
}

/** What a space or a line is painted with, to paint others with; null for nothing. */
export function paintAt(
  photoId: string,
  seen: Seen,
  way: BucketWay,
  index: number,
): { color: string; fill?: Fill | null } | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const { stepId } = seen.canvas;
  const props = photo && stepId ? livePaintOf(photo, stepId)?.props : null;
  if (!props) return null;
  const { graph, toGraph } = livePaintLayout(props, seen.frame);
  const marks = (key: 'fills' | 'edges') =>
    (props[key] as LivePaintMark[]).map((mark) => ({
      ...mark,
      ...toGraph(mark),
    }));
  if (way !== 'line') {
    const mark = faceMarks(graph, marks('fills')).get(index);
    return mark ? { color: mark.color, fill: mark.fill ?? null } : null;
  }
  const plain = {
    color: String(props.edgeColor),
    width: Number(props.edgeWidth) || 0,
  };
  const line = strokedEdges(graph, marks('edges'), plain, EDGE_REACH)[index];
  return line ? { color: line.color } : null;
}

/** The gap closed, of what is painted or is to be. */
export function setGap(photoId: string, canvas: Canvas | null, gap: number) {
  useBucket.setState({ gap });
  const stepId = canvas?.stepId;
  if (!stepId) return;
  usePhotoStore
    .getState()
    .edit(photoId, (now) => setLivePaintGap(now, stepId, gap));
}

/** The gap that is closed now. */
export function gapOf(photoId: string, canvas: Canvas | null): number {
  const photo = usePhotoStore.getState().photos[photoId];
  const own =
    canvas?.stepId && photo ? livePaintOf(photo, canvas.stepId) : null;
  return own ? Number(own.props.gap) : useBucket.getState().gap;
}
