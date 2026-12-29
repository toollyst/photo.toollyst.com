import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../src/core/types';

/** A canvas that measures every letter half an em wide. */
class Measuring {
  font = '';
  letterSpacing = '0px';
  fontVariantCaps = 'normal';
  textBaseline = 'top';
  getContext() {
    return this;
  }
  measureText(text: string) {
    const px = Number(/([\d.]+)px/.exec(this.font)?.[1]);
    const count = Array.from(text.replaceAll('\u200b', '')).length;
    return { width: (count * px) / 2, alphabeticBaseline: -px * 0.8 };
  }
}

const IMAGE = { width: 1000, height: 500 };
let boxes: typeof import('../../src/layers/text/boxes');

beforeAll(async () => {
  vi.stubGlobal('OffscreenCanvas', Measuring);
  boxes = await import('../../src/layers/text/boxes');
});
afterAll(() => vi.unstubAllGlobals());

const text = (more: Record<string, unknown> = {}) => ({
  text: 'aaaa',
  font: 'sans',
  weight: 400,
  size: 10,
  align: 'auto',
  lineHeight: 1.2,
  letterSpacing: 0,
  position: 'free',
  placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
  fit: 'fill',
  margin: 5,
  background: 'transparent',
  repeat: false,
  ...more,
});
/** The box in pixels, and the letters' size in it. */
const after = (from: Record<string, unknown>, to: Record<string, unknown>) => {
  const placement =
    boxes.boxKeepingSize(from, to, IMAGE) ?? (to.placement as Placement);
  const px = boxes.textLetters({ ...to, placement }, IMAGE)?.px;
  const { x, y, width, height } = placement;
  return {
    px,
    left: x * 1000,
    top: y * 500,
    right: (x + width) * 1000,
    bottom: (y + height) * 500,
    placement,
  };
};

describe('letters as big as they were', () => {
  it('while a text that fills its box grows', () => {
    // 200 by 100 px: four letters of 100 px.
    const now = after(text(), text({ text: 'aaaaaa' }));
    expect(now.px).toBeCloseTo(100, 6);
    expect([now.left, now.right]).toEqual(
      [350, 650].map((n) => expect.closeTo(n, 6)),
    );
    expect(now.top).toBeCloseTo(200, 6);
    const lines = after(text(), text({ text: 'aaaa\naa' }));
    expect(lines.top).toBeCloseTo(200, 6);
    expect(lines.bottom).toBeCloseTo(420, 6);
  });

  it('from the side its lines start at', () => {
    const left = after(
      text({ align: 'left' }),
      text({ align: 'left', text: 'aa' }),
    );
    expect([left.left, left.right]).toEqual(
      [400, 500].map((n) => expect.closeTo(n, 6)),
    );
    const right = after(
      text({ align: 'right' }),
      text({ align: 'right', text: 'aa' }),
    );
    expect([right.left, right.right]).toEqual(
      [500, 600].map((n) => expect.closeTo(n, 6)),
    );
  });

  it('turned as it is', () => {
    const turned = { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 90 };
    const now = after(
      text({ align: 'left', placement: turned }),
      text({ align: 'left', placement: turned, text: 'aaaaaaaa' }),
    );
    expect(now.px).toBeCloseTo(100, 6);
    // Its start stays at the top: its middle goes down by 100 px.
    expect((now.left + now.right) / 2).toBeCloseTo(500, 6);
    expect((now.top + now.bottom) / 2).toBeCloseTo(350, 6);
  });

  it('with nothing left in it, and typed in again', () => {
    const none = after(text(), text({ text: '' }));
    expect(none.px).toBeCloseTo(100, 6);
    const again = after(
      text({ text: '', placement: none.placement }),
      text({ text: 'aa', placement: none.placement }),
    );
    expect(again.px).toBeCloseTo(100, 6);
  });

  it('while a paragraph runs on under its box', () => {
    // 50 px letters, eight to a line of 200 px, a line 60 px down.
    const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.1, rotation: 0 };
    const from = text({ fit: 'wrap', placement: box });
    const now = after(from, { ...from, text: 'aaaa aaaa aaaa' });
    expect(now.top).toBeCloseTo(200, 6);
    expect(now.bottom).toBeCloseTo(370, 0);
    const back = after(
      { ...from, text: 'aaaa aaaa aaaa', placement: now.placement },
      { ...from, placement: now.placement },
    );
    expect(back.bottom).toBeCloseTo(250, 0);
    // One made roomier by hand stays so.
    const roomy = { ...box, height: 0.4 };
    expect(
      boxes.boxKeepingSize(
        { ...from, placement: roomy },
        { ...from, placement: roomy, text: 'aaaa aaaa' },
        IMAGE,
      ),
    ).toBeNull();
  });

  it('down a column, from its right', () => {
    const down = { orientation: 'vertical', upright: true, align: 'left' };
    // Four letters of 25 px down 100 px, in the middle of the box.
    const now = after(text(down), text({ ...down, text: 'aaaa\naa' }));
    expect(now.px).toBeCloseTo(25, 6);
    expect(now.right).toBeCloseTo(512.5, 6);
    expect(now.top).toBeCloseTo(200, 6);
  });
});
