import { atItsSize, type Step, styleText, touchType } from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import { styleAt, type TextLetters, type TextRun } from '@photo/engine';
import { create } from 'zustand';

/*
 * One letter of a text taken by itself: moved, turned and made bigger where
 * it stands, the rest staying where they are. Always one, never several in a
 * box of their own (docs/build/05-release.md, R-14).
 */

/** The tool in hand while letters are moved one by one. */
export const ONE_LETTER = 'one-letter';

export const useOneLetter = create<{
  photoId: string | null;
  stepId: string | null;
  letter: number | null;
}>(() => ({ photoId: null, stepId: null, letter: null }));

export type XY = readonly [number, number];

/** What a letter was given of its own. */
export function ownOf(step: Step, letter: number) {
  const runs = Array.isArray(step.values.runs)
    ? (step.values.runs as TextRun[])
    : [];
  const {
    nudge = 0,
    baselineShift = 0,
    rotation = 0,
    scale = 100,
  } = styleAt(runs, letter);
  return { nudge, baselineShift, rotation, scale };
}

/** How far up its middle is from the line, a share of its size: what it is turned about. */
const MIDDLE = 0.35;
const TOP = 0.82;
const FOOT = 0.22;

/** A letter where it is drawn: its middle, the way it stands, and its corners from its top left on. */
export function placeOfLetter(
  letters: TextLetters,
  step: Step,
  letter: number,
) {
  const glyph = letters.glyph(letter);
  if (!glyph) return null;
  const { nudge, baselineShift, rotation } = ownOf(step, letter);
  const { along, down, width, size } = glyph;
  const [dx, dy] = [(size * nudge) / 100, (-size * baselineShift) / 100];
  const on = (x: number, y: number): XY => [
    glyph.at[0] + along[0] * x + down[0] * y,
    glyph.at[1] + along[1] * x + down[1] * y,
  ];
  const turn = (-rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [mx, my] = [width / 2, -size * MIDDLE];
  const at = (x: number, y: number) =>
    on(
      dx + mx + (x - mx) * cos - (y - my) * sin,
      dy + my + (x - mx) * sin + (y - my) * cos,
    );
  return {
    middle: at(mx, my),
    corners: [
      at(0, -size * TOP),
      at(width, -size * TOP),
      at(width, size * FOOT),
      at(0, size * FOOT),
    ] as const,
    /** Over its top: where it is turned by. */
    over: (by: number) => at(mx, -size * TOP - by),
    along,
    down,
    size,
  };
}

/** The letters' nearest to a point as they are drawn, moved ones where they went. */
export function letterUnder(
  letters: TextLetters,
  step: Step,
  [x, y]: XY,
): number | null {
  const plain = letters.letterAt(x, y);
  const runs = Array.isArray(step.values.runs)
    ? (step.values.runs as TextRun[])
    : [];
  // Those a hand moved first: they may stand on others.
  for (const run of [...runs].reverse()) {
    if (!run.nudge && !run.baselineShift && !run.rotation) continue;
    for (let i = run.start; i < run.end; i++) {
      const place = placeOfLetter(letters, step, i);
      if (place && within(place.corners, x, y)) return i;
    }
  }
  return plain;
}

function within(corners: readonly XY[], x: number, y: number) {
  let on = false;
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      on = !on;
    }
  });
  return on;
}

/** A letter touched: each on top of what it has. */
export function touch(
  photo: Photo,
  stepId: string,
  letter: number,
  how: Parameters<typeof touchType>[3],
  key?: string,
) {
  const frame = layerFrame(photo);
  usePhotoStore.getState().edit(photo.id, (now) => {
    // A letter that grows leaves the others as big as they were.
    const edit = atItsSize(
      now,
      stepId,
      touchType(now, stepId, letter, how),
      frame,
    );
    return edit && { ...edit, ...(key ? { key } : {}), live: true };
  });
}

/** A letter back as the text has it. */
export function untouch(photo: Photo, stepId: string, letter: number) {
  const frame = layerFrame(photo);
  usePhotoStore.getState().edit(photo.id, (now) =>
    atItsSize(
      now,
      stepId,
      styleText(now, stepId, [{ start: letter, end: letter + 1 }], {
        nudge: null,
        baselineShift: null,
        rotation: null,
        scale: null,
      }),
      frame,
    ),
  );
}
