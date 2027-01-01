import {
  isStepOn,
  type PhotoDocument,
  type Step,
  showsThrough,
  stepLayers,
  withWraps,
} from '@photo/doc';
import {
  isOutlineProblem,
  outlineText,
  type Size,
  type SnapLetters,
  snapLettersOf,
} from '@photo/engine';

/*
 * Where the letters of the photo's texts are, for what is dragged to line up
 * with (Illustrator's Snap to Glyph): read from their fonts' files, so known
 * a little after it is first asked for.
 */

type Known = { frame: Size; lines: SnapLetters | null };
const known = new WeakMap<Step, Known>();
const asked = new WeakSet<Step>();

/** The photo's texts whose letters lie as they are drawn: on no layer that moves them. */
const textsOf = (photo: PhotoDocument): Step[] =>
  photo.steps.filter(
    (step) =>
      step.toolId === 'layer:text' &&
      isStepOn(photo, step) &&
      !showsThrough(photo, step),
  );

const isSame = (a: Size, b: Size) =>
  a.width === b.width && a.height === b.height;

/** Reads the letters of the texts that aren't read yet. */
export function readLetters(photo: PhotoDocument, frame: Size) {
  for (const step of textsOf(photo)) {
    const there = known.get(step);
    if ((there && isSame(there.frame, frame)) || asked.has(step)) continue;
    const [layer] = withWraps(photo, step, stepLayers(step) ?? []);
    if (!layer) continue;
    asked.add(step);
    void outlineText(layer.props, frame)
      .then((outline) =>
        known.set(step, {
          frame,
          lines: isOutlineProblem(outline) ? null : snapLettersOf(outline),
        }),
      )
      .catch(() => known.set(step, { frame, lines: null }))
      .finally(() => asked.delete(step));
  }
}

/** The letters read so far of texts that stay where they are; the rest are read for the next time. */
export function lettersOn(
  photo: PhotoDocument,
  frame: Size,
  moves: (step: Step) => boolean,
): SnapLetters[] {
  readLetters(photo, frame);
  return textsOf(photo).flatMap((step) => {
    const there = known.get(step);
    return !moves(step) && there?.lines && isSame(there.frame, frame)
      ? [there.lines]
      : [];
  });
}
