import {
  findWordsFlow,
  type LineApart,
  lineApart,
  type Step,
  settable,
  wordsToTextFlow,
} from '@photo/doc';
import {
  commitFlow,
  findSeen,
  heldTool,
  itemsOf,
  layerFrame,
  modelsHere,
  msg,
  photoPorts,
  usePhotoStore,
} from '@photo/editor';
import { ensureFont, type Size, type WordLine } from '@photo/engine';
import { create } from 'zustand';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  linesUnder,
  PHOTO_TEXT,
  takenLines,
  useMadeTexts,
} from '../../../shared/model/tools/photo-text';
import { lettersHere, startTyping } from '../../../shared/model/tools/typing';

/*
 * The lines of text in the photo itself: read once the tool is taken, and
 * made texts to edit, one that is pressed or all of them. Each line's font
 * is looked for as soon as the lines are there, one after another, so a
 * press finds it done.
 */

type Read = {
  /** How big the picture they were read on is. */
  size: Size;
  lines: readonly WordLine[];
  /** The steps they were read over: with others there, other lines. */
  under: readonly Step[];
};

type State = {
  read: Readonly<Record<string, Read | undefined>>;
  /** The lines being made texts now, and how many are done. */
  making: { photoId: string; lines: readonly WordLine[]; done: number } | null;
  /** The line the mouse is on, beside the photo or on it. */
  over: WordLine | null;
};

export const useLines = create<State>(() => ({
  read: {},
  making: null,
  over: null,
}));

const photoOf = (photoId: string) => usePhotoStore.getState().photos[photoId];

const sameSteps = (a: readonly Step[], b: readonly Step[]) =>
  a.length === b.length && a.every((step, i) => step === b[i]);

/** The lines of the photo that are not texts yet, from the top. */
export function linesLeft(photoId: string): readonly WordLine[] {
  const photo = photoOf(photoId);
  const read = useLines.getState().read[photoId];
  if (!photo || !read) return [];
  const taken = takenLines(photo, useMadeTexts.getState());
  return read.lines.filter((line) => !taken.has(line));
}

const apart = new WeakMap<
  WordLine,
  { under: readonly Step[]; work: Promise<LineApart | null> }
>();

/** A line taken apart, its fonts with it: worked out once for the photo as it is. */
function apartOf(photoId: string, line: WordLine): Promise<LineApart | null> {
  const photo = photoOf(photoId);
  if (!photo) return Promise.resolve(null);
  const under = linesUnder(photo);
  const known = apart.get(line);
  if (known && sameSteps(known.under, under)) return known.work;
  const work = lineApart(photo, line, photoPorts(photoId));
  apart.set(line, { under, work });
  work.catch(() => apart.delete(line));
  return work;
}

/** So many lines are looked at ahead: the rest once they are asked for. */
const AHEAD = 24;
/** The last photo whose lines are looked at ahead. */
let ahead = 0;

/** Looks at the lines before one is pressed, while the tool is in hand. */
async function lookAhead(photoId: string) {
  const mine = ++ahead;
  for (const line of linesLeft(photoId).slice(0, AHEAD)) {
    if (mine !== ahead || heldTool(photoId) !== PHOTO_TEXT) return;
    await apartOf(photoId, line).catch(() => null);
  }
}

const NONE = msg('There is no text in the photo');

/** Reads the photo's text. What was read before goes: a line of it pressed now may not be there. */
export function readLines(photoId: string) {
  stopMaking();
  useLines.setState(({ read }) => ({
    read: { ...read, [photoId]: undefined },
  }));
  return findSeen(
    photoId,
    'words',
    async (photo) => ({
      under: linesUnder(photo),
      found: await findWordsFlow(photo, photoPorts(photoId)),
    }),
    ({ under, found }) => {
      const none = 'problem' in found;
      const photo = photoOf(photoId);
      if (!photo) return;
      useLines.setState(({ read }) => ({
        over: null,
        read: {
          ...read,
          [photoId]: none
            ? { size: layerFrame(photo), lines: [], under }
            : {
                size: { width: found.width, height: found.height },
                lines: found.lines,
                under,
              },
        },
      }));
      if (none) say(NONE);
      else void lookAhead(photoId);
    },
  );
}

/** Taken up, the tool reads, unless it did and nothing under the text changed. */
export function takeLines(photoId: string) {
  const photo = photoOf(photoId);
  const read = useLines.getState().read[photoId];
  if (photo && read && sameSteps(read.under, linesUnder(photo))) {
    if (!read.lines.length) say(NONE);
    else void lookAhead(photoId);
    return;
  }
  void readLines(photoId);
}

let turn = 0;

/** Lets go of what is being made: nothing of it is there. */
export function stopMaking() {
  turn += 1;
  useLines.setState({ making: null, over: null });
}

/** Where typing starts in a text just made: at the place pressed; none, all of it picked. */
async function typeIn(photoId: string, stepId: string, at: XY | null) {
  const step = photoOf(photoId)?.steps.find(({ id }) => id === stepId);
  if (!step) return;
  const { font, weight, text, italic } = step.values;
  // Its letters are measured as they are drawn.
  await ensureFont(
    String(font),
    Number(weight),
    String(text),
    italic === true,
  ).catch(() => undefined);
  const photo = photoOf(photoId);
  const now = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !now || heldTool(photoId) !== PHOTO_TEXT) return;
  const letters = at && lettersHere(photo, now, layerFrame(photo));
  const index = at ? letters?.at(at.x, at.y).index : undefined;
  startTyping(
    photoId,
    stepId,
    index === undefined ? undefined : { start: index, end: index },
  );
}

/**
 * Takes lines of the photo away and puts them there again as texts, one
 * undo; one line alone is typed in at once, at the place pressed (`at`, in
 * the picture's pixels).
 */
export async function makeTexts(
  photoId: string,
  lines: readonly WordLine[],
  at?: XY | null,
) {
  const mine = ++turn;
  // The lines looked at ahead wait: those asked for go first.
  ahead += 1;
  useLines.setState({ making: { photoId, lines, done: 0 } });
  const found: LineApart[] = [];
  try {
    for (const [i, line] of lines.entries()) {
      const set = await apartOf(photoId, line);
      if (mine !== turn) return;
      if (set) found.push(set);
      useLines.setState({ making: { photoId, lines, done: i + 1 } });
    }
  } catch (error) {
    console.warn(error);
  }
  const erases = await modelsHere(itemsOf('erase')).catch(() => false);
  if (mine !== turn) return;
  useLines.setState({ making: null });
  const photo = photoOf(photoId);
  if (!photo) return;
  const set = found.filter(settable);
  const made = commitFlow(
    photoId,
    wordsToTextFlow(
      photo,
      {
        lines: set,
        fill: erases ? 'model' : 'texture',
      },
      photoPorts(photoId),
    ),
  );
  if (!made.done) {
    say(
      msg('This text can’t be made anew'),
      msg('Its letters don’t stand apart from what is behind them.'),
    );
    return;
  }
  const { textIds, fillIds } = made.result;
  useMadeTexts.setState(
    Object.fromEntries(
      textIds.map((id, i) => [
        id,
        { photoId, line: set[i].line, apart: set[i], fillIds },
      ]),
    ),
  );
  if (lines.length === 1) await typeIn(photoId, textIds[0], at ?? null);
  else void lookAhead(photoId);
}
