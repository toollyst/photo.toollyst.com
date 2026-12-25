import { describe, expect, it } from 'vitest';
import { endsOf, movedBy, withEnd } from '../src/features/blur/lib/range';

/* What is in focus, on a bar from the nearest that shows to the farthest. */

const whole = { near: 0, far: 100 };
/** A crop close on what is far off. */
const close = { near: 80, far: 100 };
const focus = { focus: 30, range: 15, fade: 30 };

describe('the bar of what is in focus', () => {
  it('shows it between two ends, past the bar at its ends', () => {
    expect(endsOf(focus, whole)).toEqual({ low: 15, high: 45 });
    expect(endsOf({ ...focus, focus: 5 }, whole)).toEqual({ low: 0, high: 20 });
    expect(endsOf(focus, close)).toEqual({ low: 0, high: 0 });
    expect(endsOf({ focus: 90, range: 5, fade: 6 }, close)).toEqual({
      low: 25,
      high: 75,
    });
  });

  it('an end moved leaves the other, and the transition', () => {
    const wider = withEnd(focus, whole, 'high', 65);
    expect(wider).toEqual({ focus: 40, range: 25, fade: 30 });
    expect(endsOf(wider, whole)).toEqual({ low: 15, high: 65 });
    // Of a close crop, a place on the bar is a fifth as deep.
    const near = { focus: 90, range: 5, fade: 6 };
    expect(withEnd(near, close, 'low', 50)).toEqual({
      focus: 92.5,
      range: 2.5,
      fade: 6,
    });
  });

  it('an end never passes the other', () => {
    expect(withEnd(focus, whole, 'low', 90)).toEqual({
      focus: 45,
      range: 0,
      fade: 30,
    });
    expect(withEnd(focus, whole, 'high', 0)).toMatchObject({
      focus: 15,
      range: 0,
    });
  });

  it('moved whole, it is as deep as it was, its middle on the bar', () => {
    expect(movedBy(focus, whole, 20)).toEqual({ ...focus, focus: 50 });
    expect(movedBy(focus, whole, 200)).toEqual({ ...focus, focus: 100 });
    expect(movedBy(focus, close, 0).focus).toBe(80);
  });
});
