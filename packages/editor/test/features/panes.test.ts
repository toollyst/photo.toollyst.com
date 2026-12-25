import { describe, expect, it } from 'vitest';

import { besidePanes } from '../../src/features/compare-view/lib/panes';
import { boxOf, FIT_VIEW } from '../../src/features/compare-view/lib/view';

const PHOTO = { width: 6000, height: 4000 };

/** The stage of a window: its size, and the room inside its padding. */
const stageOf = (width: number, height: number, padX = 24) => ({
  stage: { width, height },
  inner: {
    left: padX,
    top: 64,
    width: width - 2 * padX,
    height: height - 64 - 96,
  },
});

const fitOf = ({ stage, inner }: ReturnType<typeof stageOf>, image = PHOTO) => {
  const { before, now } = besidePanes(inner, stage, image);
  return {
    before: boxOf(FIT_VIEW, before.area, image),
    now: boxOf(FIT_VIEW, now.area, image),
    panes: [before.pane, now.pane],
  };
};

describe('two pictures side by side', () => {
  it('are as large as the frame of the editor was drawn with', () => {
    // 1280 × 800 with the column (320), without it, and 1024 (its column 280).
    const { before, now } = fitOf(stageOf(960, 752));
    expect(Math.round(now.width)).toBe(448);
    expect(Math.round(now.left)).toBe(488);
    expect(Math.round(before.left)).toBe(24);
    expect(before).toMatchObject({ width: now.width, top: now.top });
    expect(Math.round(now.height)).toBe(299);
    expect(Math.round(fitOf(stageOf(1280, 752)).now.width)).toBe(608);
    // There one over the other is larger still.
    expect(Math.round(fitOf(stageOf(744, 720)).now.width)).toBe(408);
    expect(Math.round(fitOf(stageOf(744, 520)).now.width)).toBe(340);
  });

  it('stand one over the other where that shows them larger', () => {
    const phone = stageOf(360, 740, 16);
    const { before, now } = fitOf(phone);
    expect(now.width).toBe(328);
    expect(before.left).toBe(now.left);
    expect(before.top + before.height).toBeLessThan(now.top);
    // One taller than wide, beside each other there too.
    const tall = fitOf(phone, { width: 1000, height: 3000 });
    expect(tall.before.top).toBe(tall.now.top);
  });

  it('share the stage without a place of both', () => {
    for (const image of [PHOTO, { width: 1000, height: 3000 }]) {
      const [before, now] = fitOf(stageOf(960, 752), image).panes;
      const apart =
        before.left + before.width < now.left ||
        before.top + before.height < now.top;
      expect(apart).toBe(true);
      expect(now.left + now.width).toBe(960);
      expect(now.top + now.height).toBe(752);
    }
  });
});
