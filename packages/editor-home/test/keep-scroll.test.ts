import { describe, expect, it } from 'vitest';

import { keepScroll } from '../src/widgets/home-screen/lib/keep-scroll';

/**
 * A scroller as a browser keeps one: its place is clamped to the room its
 * content leaves, and a scroll event comes later (the next frame), once
 * for every change since the last.
 */
class FakeScroller {
  clientHeight = 800;
  content = 800;
  private top = 0;
  private changed = false;
  private readonly listeners = new Map<string, Set<() => void>>();

  get scrollHeight() {
    return Math.max(this.content, this.clientHeight);
  }
  get scrollTop() {
    return this.top;
  }
  set scrollTop(value: number) {
    this.move(value);
  }

  /** The content's height changes: the place is clamped to the new room. */
  grow(content: number) {
    this.content = content;
    this.move(this.top);
  }
  /** Hidden (`display: none`): no box, so no room and no place. */
  hide() {
    this.clientHeight = 0;
    this.move(0);
  }

  /** The browser's next frame: one scroll event when the place moved. */
  frame() {
    if (!this.changed) return;
    this.changed = false;
    this.emit('scroll');
  }
  /** The person's hand: a wheel, a finger, a key. */
  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }

  addEventListener(type: string, listener: () => void) {
    const all = this.listeners.get(type) ?? new Set();
    all.add(listener);
    this.listeners.set(type, all);
  }
  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener);
  }

  private move(value: number) {
    const room = this.clientHeight
      ? Math.max(0, this.scrollHeight - this.clientHeight)
      : 0;
    const next = Math.max(0, Math.min(value, room));
    if (next === this.top) return;
    this.top = next;
    this.changed = true;
  }
}

describe('Home’s scroll kept', () => {
  it('goes back where it was once the content can hold it, though it comes later', () => {
    const scroller = new FakeScroller();
    // Home again: no cards yet, so no room for the place it had.
    const kept = keepScroll(scroller, 145);
    expect(scroller.scrollTop).toBe(0);
    scroller.frame();
    // The cards come (their height known): the resize says so.
    scroller.grow(945);
    kept.settle();
    expect(scroller.scrollTop).toBe(145);
    scroller.frame();
    expect(kept.stop()).toBe(145);
  });

  it('keeps the place while the content shrinks for a moment, and puts it back', () => {
    const scroller = new FakeScroller();
    scroller.grow(945);
    const kept = keepScroll(scroller, 145);
    expect(scroller.scrollTop).toBe(145);
    scroller.frame();
    // Recent read again, empty for a moment: the browser clamps the place.
    scroller.grow(800);
    kept.settle();
    scroller.frame();
    expect(scroller.scrollTop).toBe(0);
    // Read: the cards again, and the place with them.
    scroller.grow(945);
    kept.settle();
    expect(scroller.scrollTop).toBe(145);
    expect(kept.stop()).toBe(145);
  });

  it('says where the person scrolled, even when the content shrinks after (the clamp is not theirs)', () => {
    const scroller = new FakeScroller();
    scroller.grow(945);
    const kept = keepScroll(scroller, 0);
    // Scrolled to the bottom (a script, or a hand).
    scroller.scrollTop = scroller.scrollHeight;
    scroller.frame();
    // The content shrinks and the scroll event comes after it grew back.
    scroller.grow(800);
    kept.settle();
    scroller.grow(945);
    scroller.frame();
    kept.settle();
    expect(scroller.scrollTop).toBe(145);
    expect(kept.stop()).toBe(145);
  });

  it('follows the person, short content or not', () => {
    const scroller = new FakeScroller();
    scroller.grow(945);
    const kept = keepScroll(scroller, 145);
    scroller.frame();
    scroller.emit('wheel');
    scroller.scrollTop = 60;
    scroller.frame();
    expect(kept.stop()).toBe(60);

    // Less room than the place had: a hand scrolling up is still the person's.
    const short = new FakeScroller();
    short.grow(900);
    const again = keepScroll(short, 145);
    expect(short.scrollTop).toBe(100);
    short.frame();
    short.emit('wheel');
    short.scrollTop = 40;
    short.frame();
    short.grow(945);
    again.settle();
    expect(short.scrollTop).toBe(40);
    expect(again.stop()).toBe(40);
  });

  it('does not take the place of a hidden scroller', () => {
    const scroller = new FakeScroller();
    scroller.grow(945);
    const kept = keepScroll(scroller, 145);
    scroller.frame();
    // Hidden: no box, the browser forgets the place.
    scroller.hide();
    kept.settle();
    scroller.frame();
    expect(kept.stop()).toBe(145);
  });
});
