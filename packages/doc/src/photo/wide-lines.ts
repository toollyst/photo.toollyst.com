import {
  type FormValues,
  type Size,
  type Stroke,
  tracedLine,
  valuesOf,
  type WideAngleSettings,
  wideAngleSettings,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  NOT_TURNED,
  seenPoint,
  type Turn,
  takenPoint,
  turnOf,
} from '../canvas/turn';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { layerCanvas } from '../layers/layer-canvas';
import { zoneSpans } from '../read';
import { ownStep } from './own-steps';
import { WIDE_ANGLE_TOOL } from './photo-side';

/*
 * The lines a wide angle correction makes straight, level or upright, drawn
 * by their two ends on the picture its lens took: each is kept as the lens
 * bent it between them, so it lies on the horizon or the wall it was drawn
 * along.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;
type XY = { x: number; y: number };

/** What a line is to become, by the layer's own names for them. */
export type WideWay = 'lines' | 'horizontals' | 'verticals';
export const WIDE_WAYS: readonly WideWay[] = [
  'lines',
  'horizontals',
  'verticals',
];

export type WideLine = {
  way: WideWay;
  /** Its ends, 0–1 of the picture as it is seen. */
  a: XY;
  b: XY;
  /** The way it runs between them, there. */
  path: XY[];
};

/** The wide angle correction the lines are drawn for: the one selected, or the photo's own. */
export function wideAngleStep(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'selection'>,
): Step | undefined {
  const { selection } = photo;
  const selected =
    selection.kind === 'step'
      ? photo.steps.find(({ id }) => id === selection.stepId)
      : undefined;
  return selected?.toolId === WIDE_ANGLE_TOOL
    ? selected
    : ownStep(photo, WIDE_ANGLE_TOOL);
}

/** The picture a wide angle correction is given and how it is turned over that; its size is null while only drawing tells. */
function groundOf(
  photo: Steps,
  step: Step,
  source: Size,
): { size: Size | null; turn: Turn } {
  const { groups } = photo;
  if (!step.photoSide) {
    return { size: layerCanvas(photo, source), turn: NOT_TURNED };
  }
  const [start, end] = zoneSpans(photo).canvas;
  const at = photo.steps.indexOf(step);
  return {
    size: layerCanvas({ steps: photo.steps.slice(start, at), groups }, source),
    turn: turnOf({ steps: photo.steps.slice(at, end), groups }),
  };
}

const settingsOf = (values: FormValues): WideAngleSettings =>
  wideAngleSettings(values as Parameters<typeof wideAngleSettings>[0]);

const valuesIn = (step: Step): FormValues => {
  const tool = getTool(step.toolId);
  return tool ? valuesOf(tool, step) : step.values;
};

const strokesOf = (values: FormValues, way: WideWay) =>
  (values[way] ?? []) as Stroke[];

const endsOf = ({ points }: Stroke): [XY, XY] => [
  { x: points[0], y: points[1] },
  { x: points[points.length - 2], y: points[points.length - 1] },
];

/** The lines of a wide angle correction, where they are on the picture its lens took, as the photo is turned. */
export function wideLines(photo: Steps, step: Step, source: Size): WideLine[] {
  const { turn } = groundOf(photo, step, source);
  const values = valuesIn(step);
  return WIDE_WAYS.flatMap((way) =>
    strokesOf(values, way).map(({ points }): WideLine => {
      const path: XY[] = [];
      for (let i = 0; i + 1 < points.length; i += 2) {
        path.push(seenPoint(turn, { x: points[i], y: points[i + 1] }));
      }
      return { way, a: path[0], b: path[path.length - 1], path };
    }),
  );
}

const close = (n: number) => Math.round(n * 1e6) / 1e6;

const traced = (settings: WideAngleSettings, size: Size, a: XY, b: XY) =>
  tracedLine(settings, size, a, b).map(close);

/** How a line drawn between two ends runs on the picture as it is seen, before it is one of them. */
export function wideCurve(
  photo: Steps,
  step: Step,
  { a, b }: Pick<WideLine, 'a' | 'b'>,
  source: Size,
): XY[] {
  const { size, turn } = groundOf(photo, step, source);
  if (!size) return [a, b];
  const points = traced(
    settingsOf(valuesIn(step)),
    size,
    takenPoint(turn, a),
    takenPoint(turn, b),
  );
  return Array.from({ length: points.length / 2 }, (_, k) =>
    seenPoint(turn, { x: points[k * 2], y: points[k * 2 + 1] }),
  );
}

/**
 * The lines of a wide angle correction, as they were drawn: those at the
 * same ends stay as they are, the others are kept as its lens bends them.
 * Null when nothing changes.
 */
export function setWideLines(
  photo: PhotoDocument,
  stepId: string,
  lines: readonly Pick<WideLine, 'way' | 'a' | 'b'>[],
  source: Size,
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  if (!step) return null;
  const { size, turn } = groundOf(photo, step, source);
  if (!size) return null;
  const values = valuesIn(step);
  const settings = settingsOf(values);
  const near = (p: XY, q: XY) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-5;
  const edits = WIDE_WAYS.map((way): [string, Stroke[]] => {
    const had = strokesOf(values, way);
    return [
      `layer.${way}`,
      lines
        .filter((line) => line.way === way)
        .map((line) => {
          const [a, b] = [takenPoint(turn, line.a), takenPoint(turn, line.b)];
          const same = had.find((stroke) => {
            const [from, to] = endsOf(stroke);
            return near(from, a) && near(to, b);
          });
          return (
            same ?? {
              points: traced(settings, size, a, b),
              size: 1,
              erase: false,
            }
          );
        }),
    ];
  });
  return editLines(photo, step, edits, 'Wide angle lines');
}

/**
 * Sets what lens a wide angle correction undoes (its `focal`, its
 * `correction` …): the lines drawn by their ends run as that lens bends
 * them. One traced point by point stays as it was traced.
 */
export function setWideLens(
  photo: PhotoDocument,
  stepId: string,
  change: FormValues,
  source: Size,
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  if (!step) return null;
  const { size } = groundOf(photo, step, source);
  const values = valuesIn(step);
  const [before, after] = [
    settingsOf(values),
    settingsOf({ ...values, ...change }),
  ];
  const again = size
    ? WIDE_WAYS.map((way): [string, Stroke[]] => [
        `layer.${way}`,
        strokesOf(values, way).map((stroke) => {
          const [a, b] = endsOf(stroke);
          const was = traced(before, size, a, b);
          const own =
            was.length === stroke.points.length &&
            was.every((n, i) => Math.abs(n - stroke.points[i]) < 1e-4);
          return own
            ? { ...stroke, points: traced(after, size, a, b) }
            : stroke;
        }),
      ])
    : [];
  return editLines(photo, step, [
    ...Object.entries(change).map(([key, value]): [string, unknown] => [
      `layer.${key}`,
      value,
    ]),
    ...again,
  ]);
}

function editLines(
  photo: PhotoDocument,
  step: Step,
  edits: [string, unknown][],
  label?: string,
): Edit | null {
  const changed = edits.filter(
    ([path, value]) =>
      JSON.stringify(valuesIn(step)[path.slice('layer.'.length)]) !==
      JSON.stringify(value),
  );
  if (!changed.length) return null;
  const set = editStepProps(photo, step.id, changed);
  if (!set) return null;
  const { selection } = photo;
  // Lines are drawn one by one: each its own undo. A slider's drag is one.
  return label
    ? { label, steps: set.steps, selection, result: undefined }
    : { ...set, selection, result: undefined };
}
