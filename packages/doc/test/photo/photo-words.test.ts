import type { AreaAnswer, FontMatch, WordLine } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  findWordsFlow,
  isFlowProblem,
  type LineApart,
  linesApart,
  type PhotoDocument,
  valuesInFont,
  wordsReadOf,
  wordsToText,
  wordsToTextFlow,
} from '../../src';

const FRAME = { width: 1000, height: 500 };
const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const line = (text: string, y = 100, angle = 0): WordLine => ({
  x: 300,
  y,
  width: 200,
  height: 40,
  angle,
  text,
  sure: 0.9,
});

const font = (name: string): FontMatch => ({
  font: name,
  weight: 700,
  italic: false,
  like: 0.9,
  px: 20,
  letterSpacing: 2,
  middle: { x: 0.1, y: -0.05 },
  width: 6,
});

/** A line in a strip half as big, 10 pixels of what is round it on every side. */
const apart = (of: WordLine, more: Partial<LineApart> = {}): LineApart => ({
  line: of,
  scale: 2,
  strip: { width: 120, height: 40 },
  color: [200, 16, 9.7],
  lean: 0,
  ink: { left: 10, top: 10, right: 110, bottom: 30 },
  hole: [
    {
      closed: true,
      points: [
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
      ],
    },
  ],
  plain: true,
  fonts: [font('g:Inter'), font('g:Roboto')],
  ...more,
});

const made = (photo: PhotoDocument, lines: LineApart[]) => {
  const edit = wordsToText(photo, { lines, fill: 'texture' }, FRAME, []);
  if (!edit) throw new Error('Nothing was made.');
  return { ...edit, after: { ...photo, ...edit } as PhotoDocument };
};
const stepIn = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`There is no ${id}.`);
  return step;
};

describe('a line of the photo made a text', () => {
  it('is set in the font most like it, its ink where the line’s was', () => {
    const { after, result, label } = made(EMPTY, [apart(line('Open'))]);
    const [textId] = result.textIds;
    const { values, groupId } = stepIn(after, textId);
    expect(label).toBe('Photo text to a layer');
    expect(groupId && after.groups[groupId]?.name).toBe('Open');
    expect(values).toMatchObject({
      text: 'Open',
      font: 'g:Inter',
      weight: 700,
      color: '#c8100a',
      letterSpacing: 2,
      position: 'free',
    });
    const box = values.placement as Record<string, number>;
    // 40 pixels of a size, six wide, its ink's middle 4 right and 2 up of the box's.
    expect(box.height * 500).toBeCloseTo(40);
    expect(box.width * 1000).toBeCloseTo(240);
    expect((box.x + box.width / 2) * 1000).toBeCloseTo(296);
    expect((box.y + box.height / 2) * 500).toBeCloseTo(102);
    expect(after.selection).toEqual({ kind: 'step', stepId: textId });
  });

  it('turns with its line, and with what it still leaned in the strip', () => {
    const { rotation } = valuesInFont(
      apart(line('Open', 100, -8), { lean: 0.5 }),
      font('g:Inter'),
      FRAME,
    ).placement as { rotation: number };
    expect(rotation).toBe(-7.5);
  });

  it('is filled under it, where its letters were, whatever is laid on the photo', () => {
    const { after, result } = made(EMPTY, [apart(line('Open'))]);
    const fill = stepIn(after, result.fillIds[0]);
    expect(fill.toolId).toBe('layer:inpaint');
    expect(fill.values.fill).toBe('smooth');
    expect(after.steps.indexOf(fill)).toBeLessThan(
      after.steps.indexOf(stepIn(after, result.textIds[0])),
    );
    const said = JSON.stringify(fill.values);
    // A quarter into a strip of 240 × 80 pixels about (300, 100).
    expect(said).toContain('"x":0.24');
    expect(said).toContain('"y":0.16');
  });

  it('is one hole for all on a plain wall, and one each elsewhere, one undo for all', () => {
    const { result, label } = made(EMPTY, [
      apart(line('one')),
      apart(line('two', 200)),
      apart(line('three', 300), { plain: false }),
      apart(line('no font', 400), { fonts: [] }),
    ]);
    expect(label).toBe('Photo text to layers');
    expect(result.textIds).toHaveLength(3);
    expect(result.fillIds).toHaveLength(2);
  });
});

describe('what the photo’s text is read of', () => {
  const seen: AreaAnswer = {
    kind: 'words',
    width: 1000,
    height: 500,
    lines: [line('Open')],
  };

  it('is not what texts made of it say, nor the layers they are on', async () => {
    const { after, result } = made(EMPTY, [apart(line('Open'))]);
    expect(wordsReadOf(after).map(({ id }) => id)).toEqual(result.fillIds);
    const asked: string[] = [];
    await findWordsFlow(after, {
      answer: async (job) => {
        asked.push(JSON.stringify(job));
        return seen;
      },
    });
    expect(asked[0]).toContain('inpaint');
    expect(asked[0]).not.toContain('Inter');
  });

  it('is told when there is none', async () => {
    const found = await findWordsFlow(EMPTY, {
      answer: async () => ({ ...seen, lines: [] }),
    });
    expect(found).toEqual({ problem: 'no-words' });
  });

  it('is cut out with what is round it, and its fonts found there', async () => {
    const asked: unknown[] = [];
    const [one] = await linesApart(EMPTY, [line('Open')], {
      frame: FRAME,
      answer: async (job) => {
        asked.push(job.ask);
        return {
          kind: 'strip',
          strip: {
            data: new Uint8ClampedArray(4),
            width: 224,
            height: 64,
          },
        };
      },
      lineSet: async ({ rim, text }) => {
        asked.push({ rim, text });
        return apart(line(''));
      },
    });
    expect(asked).toMatchObject([
      { kind: 'strip', high: 64, line: { width: 224, height: 64 } },
      { rim: 12, text: 'Open' },
    ]);
    expect(one).toMatchObject({ scale: 1, strip: { width: 224, height: 64 } });
  });

  it('makes nothing once the photo under it changed', async () => {
    const flow = wordsToTextFlow(
      EMPTY,
      { lines: [apart(line('Open'))], fill: 'texture' },
      { frame: FRAME },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.still?.(EMPTY)).not.toBe(false);
    const { after } = made(EMPTY, [apart(line('else', 300))]);
    expect(flow.still?.(after)).toBe(false);
    expect(
      isFlowProblem(
        wordsToTextFlow(
          EMPTY,
          { lines: [apart(line('x'), { fonts: [] })], fill: 'texture' },
          { frame: FRAME },
        ),
      ),
    ).toBe(true);
  });
});
