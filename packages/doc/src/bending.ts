import type { FormValues, Size, Stroke } from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { removeStep } from './edits';
import { stepIndex } from './read';
import { editTo, laidAt, markedLayers, withLayer } from './retouch-paint';
import { placeFor, type RetouchOn, type Seen } from './retouch-place';

/*
 * What moves the photo by places put on it, as edits: a puppet's pins, and
 * planes laid along its walls. A tool goes on with the layer that has them;
 * with none, a new one goes where a retouching stroke all over the picture
 * would. With no pin or plane left, the layer goes too.
 */

export type BendKind = 'puppet' | 'perspective-warp';

/** The prop that holds what a hand puts there. */
const HOLDS: Readonly<Record<BendKind, string>> = {
  puppet: 'pins',
  'perspective-warp': 'planes',
};

/** The layer a tool that bends `on` goes on with: the one picked, else the topmost it made there. */
export const bendingLayer = (
  photo: PhotoDocument,
  kind: BendKind,
  on: RetouchOn,
): Step | null => markedLayers(photo, kind, on).at(-1) ?? null;

export type Bending = {
  kind: BendKind;
  on: RetouchOn;
  /** What of the layer's values are another now. */
  values: FormValues;
  label: string;
  /** Of one drag: one undo. */
  key?: string;
};

/** Sets what a layer bends the picture by: the one the tool goes on with, or a new one; its id, null when it went. */
export function bend(
  photo: PhotoDocument,
  { kind, on, values, label, key }: Bending,
  seen: Seen,
  others: string[],
): Edit<string | null> | null {
  if (on.held) return null;
  const holds = values[HOLDS[kind]];
  const none = Array.isArray(holds) && !holds.length;
  const step = bendingLayer(photo, kind, on);
  if (step) {
    if (none) {
      const gone = removeStep(photo, stepIndex(photo, step.id));
      return gone && { ...gone, label, result: null };
    }
    return {
      label,
      steps: photo.steps.map((each) =>
        each.id === step.id
          ? { ...each, values: { ...each.values, ...values } }
          : each,
      ),
      selection: photo.selection,
      ...(key ? { key } : {}),
      result: step.id,
    };
  }
  if (none) return null;
  const doc = withLayer(photo, on);
  const { width, height } = seen.frame;
  const whole = [{ x: 0, y: 0, width, height }];
  const place = placeFor(doc, on, { painted: whole, reads: whole }, seen);
  const made = laidAt(doc, place, { toolId: `layer:${kind}`, values }, others);
  return (
    made &&
    editTo(photo, made.photo, {
      label,
      result: made.id,
      ...(key ? { key } : {}),
    })
  );
}

/** A pin as a hand has it: where it was put (0–1), where it is now, and how far it is turned (degrees, clockwise). */
export type PlacedPin = {
  from: { x: number; y: number };
  to: { x: number; y: number };
  turn: number;
};

/** How far from a turned pin the place that says its turn is, in shares of the shorter side. */
const BESIDE = 0.03;

export const isPinMoved = ({ from, to, turn }: PlacedPin) =>
  from.x !== to.x || from.y !== to.y || turn !== 0;

/** A pin as its layer keeps it: one point where it holds, two where it went, two more for its turn. */
export function pinStroke(
  { from, to, turn }: PlacedPin,
  { width, height }: Size,
): Stroke {
  const points = [from.x, from.y];
  const turned = turn % 360 !== 0;
  if (turned || from.x !== to.x || from.y !== to.y) points.push(to.x, to.y);
  if (turned) {
    const far = BESIDE * Math.min(width, height);
    const angle = (turn * Math.PI) / 180;
    points.push(
      from.x + far / width,
      from.y,
      to.x + (far * Math.cos(angle)) / width,
      to.y + (far * Math.sin(angle)) / height,
    );
  }
  return { erase: false, size: 1, points };
}

/** The pins a layer keeps, as a hand has them. */
export function placedPins(
  strokes: readonly Stroke[],
  { width, height }: Size,
): PlacedPin[] {
  return strokes.map(({ points }) => {
    const at = (k: number) => ({ x: points[k], y: points[k + 1] });
    const from = at(0);
    const to = at(points.length >= 4 ? 2 : 0);
    if (points.length < 8) return { from, to, turn: 0 };
    const angle = (a: typeof from, b: typeof from) =>
      Math.atan2((b.y - a.y) * height, (b.x - a.x) * width);
    const turn = ((angle(to, at(6)) - angle(from, at(4))) * 180) / Math.PI;
    // The short way round, to a hundredth.
    const short = ((((turn + 180) % 360) + 360) % 360) - 180;
    return { from, to, turn: Math.round(short * 100) / 100 };
  });
}
