import { describe, expect, it } from 'vitest';

import {
  joined,
  type LineRules,
  type TextBox,
  textLines,
} from '../../src/reading/lines';

const RULES: LineRules = { inside: 0.2, sure: 0.45, grow: 1.4, least: 3 };

const near = (box: TextBox, to: TextBox) => {
  expect(box.x).toBeCloseTo(to.x, 0);
  expect(box.y).toBeCloseTo(to.y, 0);
  expect(Math.abs(box.angle - to.angle)).toBeLessThan(1.5);
};

/** The answer with boxes of `sure` in it. */
function answer(boxes: readonly (TextBox & { sure?: number })[]) {
  const [width, height] = [200, 160];
  const sure = new Float32Array(width * height);
  for (let i = 0; i < sure.length; i++) {
    const [x, y] = [(i % width) + 0.5, Math.floor(i / width) + 0.5];
    for (const box of boxes) {
      const turn = (box.angle * Math.PI) / 180;
      const [dx, dy] = [x - box.x, y - box.y];
      const along = dx * Math.cos(turn) + dy * Math.sin(turn);
      const down = dy * Math.cos(turn) - dx * Math.sin(turn);
      if (Math.abs(along) < box.width / 2 && Math.abs(down) < box.height / 2)
        sure[i] = box.sure ?? 0.9;
    }
  }
  return textLines(sure, width, height, RULES);
}

describe('the lines in what the model says of each pixel', () => {
  it('finds each, from the top, grown to the whole of its letters', () => {
    const [a, b] = [
      { x: 100, y: 120, width: 90, height: 8, angle: 0 },
      { x: 60, y: 30, width: 60, height: 12, angle: 0 },
    ];
    const found = answer([a, b]);
    expect(found).toHaveLength(2);
    near(found[0], b);
    near(found[1], a);
    expect(found[1].height).toBeGreaterThan(8 * 2);
    expect(found[1].width).toBeGreaterThan(90 + 8);
  });

  it('finds how far a line is turned, and has a column read downwards', () => {
    const turned = { x: 100, y: 80, width: 110, height: 10, angle: -14 };
    near(answer([turned])[0], turned);
    const [column] = answer([
      { x: 100, y: 80, width: 8, height: 110, angle: 0 },
    ]);
    expect(Math.abs(column.angle)).toBeCloseTo(90, 0);
    expect(column.width).toBeGreaterThan(column.height);
  });

  it('leaves out what is hardly there, and specks', () => {
    expect(
      answer([
        { x: 60, y: 40, width: 60, height: 10, angle: 0, sure: 0.3 },
        { x: 150, y: 100, width: 2, height: 2, angle: 0 },
      ]),
    ).toEqual([]);
  });
});

describe('a line the model cut in two', () => {
  const line = (x: number, width: number, more: Partial<TextBox> = {}) => ({
    x,
    y: 50,
    width,
    height: 20,
    angle: 0,
    ...more,
  });

  it('is put together where it goes on right after', () => {
    const [one, ...rest] = joined([line(50, 60), line(125, 60)]);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ x: 87.5, y: 50, width: 135, angle: 0 });
  });

  it('stays two where there is room between, or another size', () => {
    expect(joined([line(50, 60), line(150, 60)])).toHaveLength(2);
    expect(joined([line(50, 60), line(115, 60, { height: 40 })])).toHaveLength(
      2,
    );
    expect(joined([line(50, 60), line(115, 60, { y: 62 })])).toHaveLength(2);
  });
});
