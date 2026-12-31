import {
  type PathData,
  readSvg,
  type SvgDrawing,
  type SvgItem,
  type SvgPart,
  type TraceJob,
  type TraceSettings,
} from '@photo/engine';

import { visibleJobs } from '../area/area';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { aloneJobs } from '../jobs';
import { importSvgLayers } from './svg-import';

/*
 * Image Trace (Illustrator's): a picture traced into filled shapes on a
 * layer of their own on top. The window traces (VTracer, in a worker of
 * its own: the `trace` port) and gives an SVG file; it comes in as an SVG
 * file does (`readSvg` → `importSvgLayers`), with the shapes of one color
 * joined into as few paths as hold them. Every preset cuts the picture into
 * shapes that never overlap, so joining them changes nothing that shows.
 */

/** What Image Trace is asked for: a preset, colors, and what it looks at. */
export type TraceRequest = TraceSettings & {
  /** A layer (a step, or a layer's group id) traced alone; none: what shows. */
  from?: string;
};

/**
 * What a trace added: its layer (a board) and the paths on it, and what of
 * the traced file did not come in, in plain words (nothing, for a file the
 * tracer wrote; said, never left out in silence).
 */
export type Traced = { layerId: string; stepIds: string[]; skipped: string[] };

/** The name of a trace's layer. */
export const TRACE_NAME = 'Image trace';

/**
 * How many subpaths and points one color's joined path takes before the
 * next of that color starts: a size to edit, nothing left out.
 */
export const JOINED_SUBPATHS = 1000;
const JOINED_POINTS = 16_000;

/**
 * What a trace looks at: the picture as it shows (before export settings),
 * or a layer alone on a clear picture that size. Null when `from` is no
 * layer of the photo.
 */
export function traceJob(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  from?: string,
): TraceJob | null {
  const under = visibleJobs(photo);
  if (!from) return { under };
  const jobs = aloneJobs(photo, from);
  return jobs.length ? { under, jobs } : null;
}

type PathItem = Extract<SvgItem, { type: 'path' }>;

const pointsOf = (path: PathData) =>
  path.reduce((sum, subpath) => sum + subpath.points.length, 0);

/** The points the paths and shapes of `items` have, groups in them too. */
const partPoints = (items: SvgPart[]): number =>
  items.reduce(
    (n, item) =>
      n +
      (item.type === 'group'
        ? partPoints(item.items)
        : item.type === 'path' || item.type === 'shape'
          ? pointsOf(item.path)
          : 0),
    0,
  );

/** The points a drawing's paths and shapes have. */
export const drawingPoints = (drawing: SvgDrawing) =>
  drawing.groups.reduce((sum, group) => sum + partPoints(group.items), 0);

/** One color's fill, as the key its paths are joined by. */
function fillKey(item: SvgPart): string | null {
  if (item.type !== 'path' || item.stroke || item.clip) return null;
  const { fill } = item;
  return fill?.kind === 'color'
    ? `${fill.color}/${fill.opacity}/${item.opacity}`
    : null;
}

/**
 * A drawing with each color's filled paths joined into as few paths as
 * hold them (a path layer's subpaths and points), in the order the colors
 * first come, filled even-odd so holes stay holes. Only right for shapes
 * that do not overlap, as a trace's are; anything else is kept as it is.
 */
export function joinColors(drawing: SvgDrawing): SvgDrawing {
  return {
    ...drawing,
    groups: drawing.groups.map((group) => {
      const items: SvgPart[] = [];
      /** Each color's path still being filled, and its points. */
      const open = new Map<string, { path: PathItem; points: number }>();
      for (const item of group.items) {
        const key = fillKey(item);
        if (!key || item.type !== 'path') {
          items.push(item);
          continue;
        }
        const points = pointsOf(item.path);
        const now = open.get(key);
        if (
          now &&
          now.path.path.length + item.path.length <= JOINED_SUBPATHS &&
          now.points + points <= JOINED_POINTS
        ) {
          // Added to in place (the path is the join's own), so a trace of
          // many shapes joins in time that grows with them.
          now.path.path.push(...item.path);
          now.points += points;
          continue;
        }
        const joined: PathItem = {
          ...item,
          path: [...item.path],
          fillRule: 'evenodd',
        };
        open.set(key, { path: joined, points });
        items.push(joined);
      }
      return { ...group, items };
    }),
  };
}

/**
 * Puts a trace (its SVG file, read) on the photo: one layer on top, named
 * TRACE_NAME, its shapes joined by color, fitted to `frame`. One undo; null
 * when nothing in it came in.
 */
export function addTrace(
  photo: PhotoDocument,
  drawing: SvgDrawing,
  frame: { width: number; height: number },
): Edit<Traced> | null {
  const items = joinColors(drawing).groups.flatMap((group) => group.items);
  const edit = importSvgLayers(
    photo,
    { ...drawing, groups: [{ name: '', opacity: 1, items }] },
    { frame, name: TRACE_NAME },
  );
  if (!edit) return null;
  return {
    ...edit,
    label: TRACE_NAME,
    result: {
      layerId: edit.result.layerIds[0],
      stepIds: edit.result.stepIds,
      skipped: drawing.skipped,
    },
  };
}

/**
 * Image Trace: the picture as it shows, or layer `from` alone, traced by
 * the window with a preset (`logo`, `sketch`, `photo`) and at most `colors`
 * colors, into filled paths on a new layer on top. The result is that layer
 * and its paths.
 */
export async function traceFlow(
  photo: PhotoDocument,
  { from, ...settings }: TraceRequest,
  ports: Pick<PhotoPorts, 'frame' | 'trace'>,
): Promise<Flow<Traced>> {
  const job = traceJob(photo, from);
  if (!job) return { problem: 'nothing' };
  const svg = await ports.trace(job, settings);
  // Every shape and point: a trace has no most (Illustrator's has none).
  const drawing = readSvg(svg, { maxItems: Number.POSITIVE_INFINITY });
  if (!drawingPoints(drawing)) return { problem: 'empty' };
  const { frame } = ports;
  // A new layer on top: what shows may change meanwhile, the layer traced
  // alone (`from`) and the frame it is fitted to may not.
  return guarded(
    photo,
    { also: (now) => (from ? aloneJobs(now, from) : null) },
    (now) => addTrace(now, drawing, frame),
  );
}
