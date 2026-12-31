import { describe, expect, it } from 'vitest';

import { breakPlaces } from '../../src/core/text/line-breaks';
import { columnParts, wrapLines } from '../../src/layers/text/layout';
import { lettersOf } from '../../src/layers/text/letters';
import { type Measurer, planText } from '../../src/layers/text/plan';
import {
  layoutRich,
  type RichLayout,
  richText,
  styleMeasures,
} from '../../src/layers/text/rich';

/*
 * Korean, Japanese and Chinese type (docs/build/items/N-07.md, W3C klreq
 * and jlreq): where lines break, what they never start or end with, room
 * by Latin, full-width marks and columns. Every Korean letter and mark is
 * an em wide, Latin letters, digits and spaces half of one.
 */

const PX = 20;
const WIDE = /[\u3000-\u9fff\uac00-\ud7ff\uff00-\uff60]/;
const measure = (px: number) => ({
  measureText: (text: string) => ({
    width: Array.from(text).reduce(
      (sum, letter) => sum + (WIDE.test(letter) ? px : px / 2),
      0,
    ),
  }),
});

const props = (more: Record<string, unknown>) => ({
  text: '',
  font: 'sans',
  weight: 400,
  size: 10,
  color: '#000000',
  background: 'transparent',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
  fit: 'wrap',
  ...more,
});

function lay(
  more: Record<string, unknown>,
  wrap: number | null = 200,
): RichLayout {
  const values = props(more);
  const rich = richText(values);
  if (!rich) throw new Error('no text');
  return layoutRich(
    rich,
    values,
    PX,
    styleMeasures(rich, values, PX, measure),
    wrap,
    'left',
    (_style, size) => size * 0.8,
    null,
  );
}
const lines = (layout: RichLayout) =>
  layout.lines.map((line) => line.pieces.map((piece) => piece.text).join(''));

const KOREAN =
  '여름밤, 한강에서 만나요! 7월 20일(토)부터 8월 31일까지 “달빛 영화제”가 열립니다. 입장료는 ₩12,000원이고, 30% 할인은 앱(App)에서만… 자세한 것은 02-1234-5678로.';
const JAPANESE =
  '夏の夜、川辺で会いましょう。「月あかり映画祭」は、7月20日（土）から8月31日まで開かれます。入場料は￥1,200円です――お問い合わせは「ちょっと」のアプリで！';
const CHINESE =
  '夏夜，河边见！“月光电影节”（第12届）于7月20日至8月31日举行。门票￥120元，请使用《月光》应用程序购买……谢谢。';

// Told apart from the engine's own list, from klreq 7.1.2–7.1.4.
const NEVER_FIRST =
  /^[)\]}’”»）］｝〉》」』】〕,.、。，．:;!?：；！？・·ー々っゃゅょッャュョ%％]/;
const NEVER_LAST = /[([{‘“«（［｛〈《「『【〔₩￥$]$/;
const APART = [/\d$/, /^\d/, /―$/, /^―/, /…$/, /^…/] as const;

describe('where East Asian lines break', () => {
  it.each([
    ['한강에서', 'words', true, []],
    ['한강에서', 'letters', true, [1, 2, 3]],
    // Its own marks stay with it, and what a number is.
    ['(한강)에서!', 'letters', true, [2, 4, 5]],
    ['₩12,000원', 'letters', true, [7]],
    ['Adobe의', 'words', true, []],
    ['Adobe의', 'letters', true, [5]],
    ['大韓民國', 'words', false, [1, 2, 3]],
    // Korean words in Chinese characters stay whole.
    ['大韓民國은', 'words', true, []],
    ['「月」、火', 'words', false, [4]],
    ['――', 'letters', false, []],
    ['"한강"', 'letters', true, [2]],
    // A letter taken apart, as a Mac names files.
    ['한강'.normalize('NFD'), 'letters', true, [3]],
    ['hello', 'letters', false, []],
  ] as const)('%s by %s', (text, breaks, hangul, places) => {
    expect(breakPlaces(Array.from(text), breaks, hangul)).toEqual(places);
  });

  it.each(['single-line', 'every-line'])(
    'never starts or ends a line with what can’t, at any width: %s',
    (composer) => {
      for (const text of [KOREAN, JAPANESE, CHINESE]) {
        for (const breaks of ['words', 'letters']) {
          for (const wideMarks of ['full', 'trim', 'half']) {
            for (let width = 130; width <= 720; width += 10) {
              const set = lay({ text, breaks, composer, wideMarks }, width);
              const all = lines(set);
              const said = `${width} ${breaks} ${wideMarks}\n${all.join('\n')}`;
              // Nothing is lost.
              expect(all.join('').replace(/\s/g, ''), said).toBe(
                text.replace(/\s/g, ''),
              );
              if (set.broken) continue;
              all.forEach((line, i) => {
                const next = all[i + 1];
                if (i) expect(line, said).not.toMatch(NEVER_FIRST);
                if (next === undefined) return;
                expect(line, said).not.toMatch(NEVER_LAST);
                for (let k = 0; k < APART.length; k += 2) {
                  // Phone numbers and dates break at their spaces and hyphens.
                  const apart =
                    APART[k].test(line) &&
                    APART[k + 1].test(next) &&
                    !text.includes(`${line.slice(-4)} ${next.slice(0, 3)}`);
                  expect(apart, said).toBe(false);
                }
                // No line is over by more than a rounding.
                expect(set.lines[i].width, said).toBeLessThanOrEqual(
                  width + 1e-6,
                );
              });
            }
          }
        }
      }
    },
  );

  it('keeps Korean words whole by words, and fills lines by letters', () => {
    const words = KOREAN.split(' ');
    for (let width = 200; width <= 600; width += 20) {
      const byWords = lines(lay({ text: KOREAN }, width));
      for (const word of byWords.join(' ').split(' ')) {
        expect(words).toContain(word);
      }
      const set = lay({ text: KOREAN, breaks: 'letters' }, width);
      const all = lines(set);
      set.lines.slice(0, -1).forEach((line, i) => {
        // What kept the next letter off is that it goes with those after it.
        const next = all[i + 1];
        const places = breakPlaces(Array.from(next), 'letters', true);
        const first = next.slice(0, places[0]).split(' ')[0];
        const { width: more } = measure(PX).measureText(` ${first}`);
        expect(width - line.width).toBeLessThan(more + 1e-6);
      });
    }
  });

  it('is the same for plain text, and cuts a word too long where it may', () => {
    const plain = (text: string, width: number, breaks?: 'letters') =>
      wrapLines(measure(PX), [text], width, breaks);
    for (const text of [KOREAN, JAPANESE, CHINESE]) {
      for (let width = 200; width <= 600; width += 40) {
        expect(plain(text, width)).toEqual(lines(lay({ text }, width)));
        expect(plain(text, width, 'letters')).toEqual(
          lines(lay({ text, breaks: 'letters' }, width)),
        );
      }
    }
    expect(plain('상자보다긴(낱말)입니다', 110)).toEqual([
      '상자보다긴',
      '(낱말)입니',
      '다',
    ]);
  });
});

it('a word too long for its line is broken, the first of it too', () => {
  const plain = (text: string) => wrapLines(measure(PX), [text], 40);
  expect(plain('abcdefg hi')).toEqual(['abcd', 'efg', 'hi']);
  expect(plain('hi abcdefg')).toEqual(['hi', 'abcd', 'efg']);
});

describe('justified lines without spaces', () => {
  it.each(['horizontal', 'vertical'])(
    'reach both edges by room between their letters: %s',
    (orientation) => {
      const text = JAPANESE.replace(/\s/g, '');
      const set = lay({ text, align: 'justify', orientation }, 333);
      const all = set.lines.slice(0, -1);
      expect(all.length).toBeGreaterThan(2);
      for (const line of all) {
        expect(line.width).toBeCloseTo(333, 6);
        const last = line.pieces[line.pieces.length - 1];
        expect(last.at + last.width).toBeCloseTo(333, 6);
        // A number is kept together.
        for (const piece of line.pieces) {
          if (/^\d+$/.test(piece.text)) expect(piece.tracking).toBeUndefined();
        }
      }
      expect(set.lines.at(-1)?.width).toBeLessThan(333);
    },
  );
});

describe('room between Korean and Latin', () => {
  const at = (set: RichLayout, text: string) =>
    set.lines
      .flatMap((line) => line.pieces)
      .find((piece) => piece.text.startsWith(text));

  it('is as wide as asked where they meet, not at a space nor a line’s end', () => {
    const text = 'Adobe의 앱 3개, AI로';
    const plain = lay({ text }, null);
    const set = lay({ text, latinGap: 25 }, null);
    // e|의, 3|개 and I|로: five pixels each.
    expect(set.width - plain.width).toBeCloseTo(15, 6);
    expect(at(set, '의')?.at).toBeCloseTo(
      (at(plain, 'Adobe')?.width ?? 0) - 15,
      6,
    );
    const tight = lay({ text, latinGap: -10 }, null);
    expect(plain.width - tight.width).toBeCloseTo(6, 6);
    // "Adobe" alone on its line: no room after it.
    const wrapped = lay(
      { text: 'Adobe의', breaks: 'letters', latinGap: 25 },
      55,
    );
    expect(lines(wrapped)).toEqual(['Adobe', '의']);
    expect(wrapped.lines[0].width).toBe(50);
  });
});

describe('full-width marks', () => {
  const width = (text: string, wideMarks: string, wrap: number | null = null) =>
    lay({ text, wideMarks }, wrap).width / PX;

  it('close up where they meet and at a line’s edges, or are half wide', () => {
    expect(width('甲「乙」丙', 'full')).toBe(5);
    expect(width('甲「乙」丙', 'trim')).toBe(5);
    expect(width('甲「乙」丙', 'half')).toBe(4);
    // 」、「 : one blank between each two.
    expect(width('甲」「乙', 'trim')).toBe(3.5);
    expect(width('甲」。乙', 'trim')).toBe(3.5);
    expect(width('甲「『乙', 'trim')).toBe(3.5);
    // At the edges.
    // Korean's own space and stops beside one are room enough.
    const spaced = width('甲 乙', 'trim');
    expect(width('甲 《乙', 'trim')).toBe(spaced + 0.5);
    expect(width('甲》 乙', 'trim')).toBe(spaced + 0.5);
    expect(width('甲》, 乙', 'trim')).toBe(width('甲, 乙', 'trim') + 0.5);
    expect(width('「甲」', 'trim')).toBe(2);
    expect(width('「甲」', 'full')).toBe(3);
  });

  it('are drawn in the half that is left, the caret between them', () => {
    const values = props({
      text: '「甲」「乙」',
      wideMarks: 'trim',
      position: 'free',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    const image = { width: 200, height: 200 };
    const plan = planText(values, image, measure as Measurer);
    if (!plan?.pieces) throw new Error('no plan');
    const left = -100;
    expect(plan.pieces.map(({ text, x }) => [text, x - left])).toEqual([
      // Its blank half is off the line's start.
      ['「', -10],
      ['甲', 10],
      ['」', 30],
      ['「', 40],
      ['乙', 60],
      ['」', 80],
    ]);
    const letters = lettersOf(values, plan, measure as Measurer);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => letters.caret(i)?.[0][0])).toEqual([
      0, 10, 30, 50, 60, 80, 90,
    ]);
  });
});

describe('columns', () => {
  it('set commas, full stops and what is called out after a letter as columns do', () => {
    const parts = columnParts('안녕, 또 봐. 3.5%! 갈까?', false, 2);
    expect(
      parts.filter(({ corner }) => corner).map(({ text }) => text),
    ).toEqual([',', '.']);
    expect(parts.at(-1)).toEqual({ text: '?', upright: true });
    expect(parts.find(({ text }) => text.includes('.5'))?.upright).toBe(false);
  });

  it('take half an em for one, at the top right of its cell', () => {
    const values = props({
      text: '봐.요',
      orientation: 'vertical',
      position: 'free',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    const image = { width: 200, height: 200 };
    const plan = planText(values, image, measure as Measurer);
    if (!plan?.pieces) throw new Error('no plan');
    const [letter, stop, next] = plan.pieces;
    expect(next.y - letter.y).toBeCloseTo(30, 6);
    // Right of the column's middle, above the letters' baseline.
    expect(stop.x).toBe(letter.x + PX - PX / 2);
    expect(stop.y - letter.y).toBeLessThan(PX * 0.7);
    const letters = lettersOf(values, plan, measure as Measurer);
    const down = [0, 1, 2, 3].map((i) => letters.caret(i)?.[0][1] ?? 0);
    expect(down.map((y) => y - down[0])).toEqual([0, 20, 30, 50]);
  });

  it('carry a full-width full stop to the top right wherever its font has it, and turn brackets about their square', () => {
    const values = props({
      text: '「봐。',
      orientation: 'vertical',
      position: 'free',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    const image = { width: 200, height: 200 };
    const stopIn = (right?: number, top?: number) => {
      const plan = planText(
        values,
        image,
        Object.assign((px: number) => (measure as Measurer)(px), {
          inkRight: () => right ?? null,
          inkTop: () => top ?? null,
        }),
      );
      if (!plan?.pieces) throw new Error('no plan');
      return plan.pieces;
    };
    const [bracket, letter, stop] = stopIn();
    expect(bracket).toMatchObject({ text: '「', m: [0, 1, -1, 0] });
    expect(letter.y - bracket.y).toBeCloseTo(PX + PX * 0.8, 6);
    // Its ink's right end at 0.95 of the square, its top at 0.07.
    const middle = letter.x + PX / 2;
    const cell = letter.y - PX * 0.8 + PX;
    for (const [right, top] of [
      [7, 5],
      [13, 10],
    ]) {
      const { x, y } = stopIn(right, top)[2];
      expect(x + right).toBeCloseTo(middle + 0.45 * PX, 6);
      expect(y - top).toBeCloseTo(cell + 0.07 * PX, 6);
    }
    expect(stop.x + 0.35 * PX).toBeCloseTo(middle + 0.45 * PX, 6);
  });
});
