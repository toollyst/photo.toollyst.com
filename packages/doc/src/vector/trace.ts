import type {
  SvgItem,
  TracedPicture,
  TraceJob,
  TraceSettings,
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
 * layer of their own on top. The window traces (in a worker of its own:
 * the `trace` port) and gives each color's outlines, which come in as an
 * SVG file's paths do (`importSvgLayers`). A color lies a little way under
 * those over it, so nothing shows between two.
 */

/** What Image Trace is asked for: a preset, colors, and what it looks at. */
export type TraceRequest = TraceSettings & {
  /** A layer (a step, or a layer's group id) traced alone; none: what shows. */
  from?: string;
};

/** What a trace added: its layer (a board) and the paths on it. */
export type Traced = { layerId: string; stepIds: string[] };

/** The name of a trace's layer. */
export const TRACE_NAME = 'Image trace';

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

/** The points a trace's paths have. */
export const tracedPoints = ({ shapes }: TracedPicture): number =>
  shapes.reduce(
    (sum, { path }) =>
      sum + path.reduce((n, { points }) => n + points.length, 0),
    0,
  );

/** No line round a traced shape. */
const UNSTROKED = {
  stroke: null,
  strokeWidth: 0,
  dash: 'solid',
  dashes: [],
  cap: 'butt',
  join: 'miter',
  miterLimit: 4,
} as const satisfies Partial<SvgItem>;

/**
 * Puts a trace on the photo: one layer on top, named TRACE_NAME, a path
 * for each color, the lowest first, fitted to `frame`. One undo; null when
 * there is nothing in it.
 */
export function addTrace(
  photo: PhotoDocument,
  { width, height, shapes }: TracedPicture,
  frame: { width: number; height: number },
): Edit<Traced> | null {
  const items = shapes.map(
    ({ color, path }): SvgItem => ({
      type: 'path',
      name: '',
      path,
      fill: { kind: 'color', color, opacity: 1 },
      fillRule: 'evenodd',
      ...UNSTROKED,
      opacity: 1,
    }),
  );
  const edit = importSvgLayers(
    photo,
    { width, height, groups: [{ name: '', opacity: 1, items }], skipped: [] },
    { frame, name: TRACE_NAME },
  );
  if (!edit) return null;
  return {
    ...edit,
    label: TRACE_NAME,
    result: {
      layerId: edit.result.layerIds[0],
      stepIds: edit.result.stepIds,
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
  const traced = await ports.trace(job, settings);
  if (!tracedPoints(traced)) return { problem: 'empty' };
  const { frame } = ports;
  // A new layer on top: what shows may change meanwhile, the layer traced
  // alone (`from`) and the frame it is fitted to may not.
  return guarded(
    photo,
    { also: (now) => (from ? aloneJobs(now, from) : null) },
    (now) => addTrace(now, traced, frame),
  );
}
