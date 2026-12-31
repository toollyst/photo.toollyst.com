import type { PixelBox, Size, Stroke } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { holeKey } from '../retouch/erase';
import { editTo } from '../retouch/retouch-paint';
import {
  type Hole,
  holesOf,
  piecesTouch,
  stepHoles,
  strokePiece,
} from './holes';

/*
 * Which fills an edit left to be drawn, told hole by hole: not by the step's
 * picture, which every edit under it makes another one. So what stops a
 * fill takes back just what was asked for and never seen, and keeps what
 * was erased before.
 */

const INPAINT = 'layer:inpaint';

type Doc = Pick<PhotoDocument, 'steps' | 'groups'>;

/** A hole: its key on its layer, all that says what is filled there, and its box in pixels. */
export type SaidHole = { key: string; what: string; box: PixelBox };

/** A hole's strokes and what was taken back of it, whatever else its layer has. */
function whatOf(step: Step, hole: Hole, frame: Size): string {
  const mask = stepHoles(step);
  const strokes = mask?.strokes ?? [];
  const own = hole.pieces.map(({ stroke }) =>
    stroke === 'base' ? mask?.base : strokes[stroke],
  );
  const back: Stroke[] = strokes.filter(
    (stroke, i) =>
      stroke.erase &&
      hole.pieces.some((piece) =>
        piecesTouch(piece, strokePiece(stroke, i, frame)),
      ),
  );
  return JSON.stringify([own, back, mask?.within ?? null]);
}

/** The holes of a fill; none for another layer. */
export const saidHoles = (step: Step, frame: Size): SaidHole[] =>
  step.toolId === INPAINT
    ? holesOf(step, frame).map((hole) => ({
        key: holeKey(step.id, hole),
        what: whatOf(step, hole, frame),
        box: hole.box,
      }))
    : [];

/** The fills of a photo, the lowest first. */
export const fillSteps = ({ steps }: Doc): Step[] =>
  steps.filter(({ toolId }) => toolId === INPAINT);

/** Whether an edit changed what is erased, and nothing else. */
export function onlyFillsChanged(before: Doc, after: Doc): boolean {
  const others = ({ steps }: Doc) =>
    steps.filter(({ toolId }) => toolId !== INPAINT);
  const [a, b] = [others(before), others(after)];
  return a.length === b.length && a.every((step, i) => step === b[i]);
}

/** What is erased as it was `then`, and all else as it is: the fills put in since go, those taken out or moved are back where they were. */
export function fillsAs(photo: PhotoDocument, then: Doc): Edit | null {
  const steps = photo.steps.filter(({ toolId }) => toolId !== INPAINT);
  const groups = { ...photo.groups };
  then.steps.forEach((step, i) => {
    if (step.toolId !== INPAINT) return;
    const under = then.steps
      .slice(0, i)
      .findLast(({ id }) => steps.some((each) => each.id === id));
    const at = under ? steps.findIndex(({ id }) => id === under.id) + 1 : 0;
    steps.splice(at, 0, step);
    const { groupId } = step;
    if (groupId && !groups[groupId] && then.groups[groupId]) {
      groups[groupId] = then.groups[groupId];
    }
  });
  const same =
    steps.length === photo.steps.length &&
    steps.every((step, i) => step === photo.steps[i]);
  return same
    ? null
    : editTo(
        photo,
        { ...photo, steps, groups },
        { label: 'Stop erasing', result: undefined },
      );
}
