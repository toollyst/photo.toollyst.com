import { describe, expect, it } from 'vitest';

import { jobOf, setTextWrap, toggleLock, withWraps } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * Illustrator's Text Wrap: the layers above area type with it on are what
 * the text's job wraps around.
 */

const AREA = {
  text: 'Words',
  position: 'free',
  fit: 'wrap',
  placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
};

const BALL = {
  shape: 'ellipse',
  placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
};

function poster() {
  const under = layered(EMPTY, 'layer:shape', { values: BALL });
  const text = layered(under.photo, 'layer:text', { values: AREA });
  const over = layered(text.photo, 'layer:shape', { values: BALL });
  return { photo: over.photo, under: under.id, text: text.id, over: over.id };
}

const wrapOf = (photo: ReturnType<typeof poster>['photo'], id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error('no step');
  return jobOf(photo, step).layers[0].props.wrapAround as unknown[];
};

describe('text wrap', () => {
  it('wraps text around the layers above it that have it on, as they draw', () => {
    const { photo, under, text, over } = poster();
    expect(wrapOf(photo, text)).toEqual([]);
    const made = after(
      photo,
      setTextWrap(photo, [under, over], { on: true, offset: 2 }),
    );
    // Only the shape above it: one under it doesn't wrap it.
    const [wrap] = wrapOf(made, text) as {
      kind: string;
      offset: number;
      props: Record<string, unknown>;
    }[];
    expect(wrapOf(made, text)).toHaveLength(1);
    expect(wrap).toMatchObject({ kind: 'shape', offset: 2, invert: false });
    expect(wrap.props.placement).toEqual(BALL.placement);
    // Hidden, it wraps nothing.
    const hidden = {
      ...made,
      steps: made.steps.map((step) =>
        step.id === over ? { ...step, enabled: false } : step,
      ),
    };
    expect(wrapOf(hidden, text)).toEqual([]);
    // Text that doesn't flow in a box is left as it is.
    const step = made.steps.find((each) => each.id === text);
    if (!step) throw new Error('no text');
    const point = { id: 'l', kind: 'text', props: { ...AREA, fit: 'shrink' } };
    expect(withWraps(made, step, [point])).toEqual([point]);
  });

  it('makes and releases a wrap in one undo, leaving locked ones alone', () => {
    const { photo, over, text } = poster();
    expect(setTextWrap(photo, [over], { on: false })).toBeNull();
    const made = after(
      photo,
      setTextWrap(photo, [over], { on: true, invert: true }),
    );
    const values = made.steps.find((step) => step.id === over)?.values;
    expect(values).toMatchObject({ textWrap: true, textWrapInvert: true });
    expect(setTextWrap(made, [over], { on: true, invert: true })).toBeNull();
    const released = after(made, setTextWrap(made, [over], { on: false }));
    expect(wrapOf(released, text)).toEqual([]);
    const locked = after(photo, toggleLock(photo, { stepId: over }));
    expect(setTextWrap(locked, [over], { on: true })).toBeNull();
  });
});
