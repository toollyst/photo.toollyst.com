import type {
  FontMatch,
  FormValues,
  LineSet,
  PathData,
  Placement,
  Size,
  WordLine,
  Words,
} from '@photo/engine';

import { answerJob, maskValues } from '../area/area';
import { photoIndex } from '../area/area-uses';
import type { FillBy } from '../area/area-work';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { settle } from '../edit';
import { insertStep } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, FlowProblem, PhotoPorts } from '../flows';
import { isThing } from '../layers/draws';
import { addLayer } from '../layers/layers';
import {
  BOARD_TOOL,
  groupChain,
  groupSpan,
  isStepOn,
  zoneSpans,
} from '../read';
import { NEW_FILL } from '../retouch/retouch';

/*
 * The text in a photo written anew: its lines are found and read on the
 * picture as it shows, but for the texts laid on it, and one of them, or
 * all, taken away (the letters alone, filled from round them) and put there
 * again as text layers, set as they were. One edit.
 */

const TEXT_TOOL = 'layer:text';

/** The photo as it shows without the texts on it, nor the layers that hold nothing else. */
const withoutTexts = (photo: PhotoDocument): PhotoDocument => {
  const others = photo.steps.filter(({ toolId }) => toolId !== TEXT_TOOL);
  const holding = new Set(
    others.flatMap(({ toolId, groupId }) =>
      toolId === BOARD_TOOL ? [] : groupChain(photo.groups, groupId),
    ),
  );
  return {
    ...photo,
    steps: others.filter(
      ({ toolId, groupId }) =>
        toolId !== BOARD_TOOL || !groupId || holding.has(groupId),
    ),
  };
};

/** What the lines are read of: compared, to know whether they are still there. */
export const wordsReadOf = (photo: PhotoDocument): readonly Step[] =>
  withoutTexts(photo).steps.filter((step) => isStepOn(photo, step));

const asked = (photo: PhotoDocument, ask: Parameters<typeof answerJob>[1]) =>
  answerJob(withoutTexts(photo), ask, {});

/** The lines of text in the photo, from the top. `no-words` when there are none. */
export async function findWordsFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'answer'>,
): Promise<Words | FlowProblem> {
  const said = await ports.answer(asked(photo, { kind: 'words' }));
  if (said.kind !== 'words' || !said.lines.length) {
    return { problem: 'no-words' };
  }
  const { width, height, lines } = said;
  return { width, height, lines };
}

/** How tall a line is looked at, in pixels, at most, and how much round it, in shares of it. */
const HIGH = 160;
const LOW = 24;
const RIM = 0.3;
const WIDEST = 6000;

/** A line taken apart, and where the strip of it lies. */
export type LineApart = LineSet & {
  line: WordLine;
  /** Pixels of the picture to one of the strip, and how big the strip is. */
  scale: number;
  strip: Size;
};

export type WordsPorts = Pick<PhotoPorts, 'answer' | 'lineSet' | 'frame'>;

/** A line's letters, what is behind them and its fonts; null when nothing stands apart there. */
export async function lineApart(
  photo: PhotoDocument,
  line: WordLine,
  ports: WordsPorts,
): Promise<LineApart | null> {
  const high = Math.round(Math.min(HIGH, Math.max(LOW, line.height)));
  const rim = Math.round(high * RIM);
  const scale = line.height / high;
  const said = await ports.answer(
    asked(photo, {
      kind: 'strip',
      line: {
        ...line,
        width: line.width + 2 * rim * scale,
        height: line.height + 2 * rim * scale,
      },
      high: high + 2 * rim,
      most: WIDEST,
    }),
  );
  if (said.kind !== 'strip') return null;
  const { width, height } = said.strip;
  const found = await ports.lineSet({
    strip: said.strip,
    rim,
    text: line.text,
  });
  return found && { ...found, line, scale, strip: { width, height } };
}

/** Lines taken apart one after another; those nothing stands apart in are left out. */
export async function linesApart(
  photo: PhotoDocument,
  lines: readonly WordLine[],
  ports: WordsPorts,
): Promise<LineApart[]> {
  const apart: LineApart[] = [];
  for (const line of lines) {
    const found = await lineApart(photo, line, ports);
    if (found) apart.push(found);
  }
  return apart;
}

/** Where a place in a strip, turned by `more` degrees, is in its picture, in pixels. */
const onPicture =
  ({ line, scale, strip }: LineApart, more = 0) =>
  (x: number, y: number) => {
    const turn = ((line.angle + more) * Math.PI) / 180;
    const along = (x - strip.width / 2) * scale;
    const down = (y - strip.height / 2) * scale;
    return {
      x: line.x + along * Math.cos(turn) - down * Math.sin(turn),
      y: line.y + along * Math.sin(turn) + down * Math.cos(turn),
    };
  };

/** What to take away for a line to be gone, 0–1 of the photo. */
function holeOnPhoto(apart: LineApart, frame: Size): PathData {
  const put = onPicture(apart);
  const at = ({ x, y }: { x: number; y: number }) => {
    const to = put(x * apart.strip.width, y * apart.strip.height);
    return { x: to.x / frame.width, y: to.y / frame.height };
  };
  return apart.hole.map((loop) => ({
    ...loop,
    points: loop.points.map((point) => ({
      ...at(point),
      ...(point.in ? { in: at(point.in) } : {}),
      ...(point.out ? { out: at(point.out) } : {}),
    })),
  }));
}

/** The box of a line set in a font, its ink where the line's is. */
export function boxInFont(
  apart: LineApart,
  font: FontMatch,
  frame: Size,
): Placement {
  const { ink, line, scale, lean } = apart;
  const size = font.px * scale;
  const middle = onPicture(apart, lean)(
    (ink.left + ink.right) / 2,
    (ink.top + ink.bottom) / 2,
  );
  const angle = line.angle + lean;
  const turn = (angle * Math.PI) / 180;
  const [x, y] = [font.middle.x * size, font.middle.y * size];
  const width = font.width * size;
  return {
    x:
      (middle.x - x * Math.cos(turn) + y * Math.sin(turn) - width / 2) /
      frame.width,
    y:
      (middle.y - x * Math.sin(turn) - y * Math.cos(turn) - size / 2) /
      frame.height,
    width: width / frame.width,
    height: size / frame.height,
    rotation: Math.round(angle * 100) / 100,
  };
}

const hex = (color: readonly number[]) =>
  `#${color
    .map((each) => Math.round(each).toString(16).padStart(2, '0'))
    .join('')}`;

/** What a text is set to for a line set in a font. */
export const valuesInFont = (
  apart: LineApart,
  font: FontMatch,
  frame: Size,
): FormValues => ({
  font: font.font,
  weight: font.weight,
  italic: font.italic,
  letterSpacing: font.letterSpacing,
  placement: boxInFont(apart, font, frame),
});

/** Where the lines are taken away: from the photo itself, or over all that is laid on it when something is. */
function holesAt(photo: PhotoDocument): number {
  const on = withoutTexts(photo);
  const thing = on.steps.findLast(
    (step) => isStepOn(photo, step) && isThing(on, step),
  );
  if (!thing) return photoIndex(photo);
  const outermost = groupChain(photo.groups, thing.groupId).at(-1);
  const span = outermost ? groupSpan(photo, outermost) : null;
  const at = span?.end ?? photo.steps.indexOf(thing);
  return Math.min(at + 1, zoneSpans(photo).layer[1]);
}

/** Whether a line can be put there again: it stands apart, and some font draws it. */
export const settable = ({ fonts, hole }: LineApart): boolean =>
  !!fonts.length && !!hole.length;

export type WordsToText = {
  lines: readonly LineApart[];
  /** What fills where a line was on what is no plain wall: the model, or the texture round it. */
  fill: Exclude<FillBy, 'smooth'>;
};

/** What was made of the lines: the text of each that is `settable`, in their order, and the fills where they were. */
export type TextsMade = { textIds: string[]; fillIds: string[] };

/** The lines taken away and put there again as texts. */
export function wordsToText(
  photo: PhotoDocument,
  { lines, fill }: WordsToText,
  frame: Size,
  others: string[],
): Edit<TextsMade> | null {
  const set = lines.filter(settable);
  if (!set.length) return null;
  let now = photo;
  const steps: Edit<unknown>[] = [];
  const next = <R>(edit: Edit<R> | null): R | null => {
    if (!edit) return null;
    steps.push(edit);
    now = settle(now, edit);
    return edit.result;
  };
  // What is round a line tells what is behind it: one hole each, but where that is plain.
  const plain = set.filter((each) => each.plain);
  const ways: [FillBy, LineApart[]][] = [
    ...(plain.length ? [['smooth', plain] as [FillBy, LineApart[]]] : []),
    ...set
      .filter((each) => !each.plain)
      .map((each): [FillBy, LineApart[]] => [fill, [each]]),
  ];
  const fillIds: string[] = [];
  for (const [way, some] of ways) {
    const id = next(
      insertStep(
        { ...now, selection: { kind: 'output' } },
        {
          toolId: 'layer:inpaint',
          index: holesAt(now),
          values: {
            ...NEW_FILL,
            fill: way,
            ...maskValues({
              kind: 'area',
              area: {
                parts: [
                  {
                    op: 'add',
                    shape: {
                      kind: 'lasso',
                      path: some.flatMap((each) => holeOnPhoto(each, frame)),
                    },
                  },
                ],
                feather: 0,
                invert: false,
              },
            }),
          },
          others,
        },
      ),
    );
    if (id) fillIds.push(id);
  }
  const textIds = set.flatMap((each) => {
    const [font] = each.fonts;
    const id = next(
      addLayer(
        { ...now, selection: { kind: 'output' } },
        {
          toolId: TEXT_TOOL,
          name: each.line.text.slice(0, 40),
          values: {
            text: each.line.text,
            color: hex(each.color),
            align: 'left',
            position: 'free',
            size:
              Math.round(
                ((font.px * each.scale) / Math.min(frame.width, frame.height)) *
                  1e4,
              ) / 100,
            ...valuesInFont(each, font, frame),
          },
        },
        others,
      ),
    );
    return id ? [id] : [];
  });
  const last = steps.at(-1);
  if (!last || !textIds.length) return null;
  return {
    ...last,
    label: set.length > 1 ? 'Photo text to layers' : 'Photo text to a layer',
    steps: now.steps,
    groups: now.groups,
    selection: { kind: 'step', stepId: textIds[textIds.length - 1] },
    result: { textIds, fillIds },
  };
}

/** Lines taken apart (`lineApart`) of a photo, taken away and put there again as text layers, each in the font most like it. */
export function wordsToTextFlow(
  photo: PhotoDocument,
  how: WordsToText,
  { frame }: Pick<PhotoPorts, 'frame'>,
): Flow<TextsMade> {
  if (!how.lines.some(settable)) return { problem: 'no-words' };
  return guarded(photo, { also: wordsReadOf }, (now, others) =>
    wordsToText(now, how, frame, others),
  );
}
