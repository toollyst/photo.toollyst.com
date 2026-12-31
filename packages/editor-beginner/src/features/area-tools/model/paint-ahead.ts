import { passObject, type ReadThing } from '@photo/editor';
import {
  type KeptAnswer,
  type Paint,
  renderEngine,
  type Size,
} from '@photo/engine';

import { paint, usePainted } from '../../../shared/model/tools/painted';
import type { XY } from '../lib/box';
import { findValues } from './find-values';
import { saysOf } from './reading';

/** Where the hand is: a pixel of the picture, and the place on the screen (null for the keyboard's cross). */
export type HandAt = { at: XY; client: XY | null };

/** A hand that hasn't gone this far (CSS px) since it pressed is still there: what it picked is shown by its line alone. */
const GONE = 4;

const same = (a: XY, b: XY) => a.x === b.x && a.y === b.y;

/**
 * Paints what a press would select where the hand is. One ask at a time,
 * the last place it went to next; the paint before stays until the next is
 * known. Off the photo there is none, nor where the hand just pressed.
 */
export class PaintAhead {
  private hand: HandAt | null = null;
  /** The place and values painted, or asked of. */
  private done = '';
  private asking = false;
  /** A thing's answers, which are one place's alone. */
  private mine: KeptAnswer | null = null;
  private pressed: HandAt | null = null;
  private closed = false;

  constructor(
    private readonly photoId: string,
    private readonly thing: ReadThing,
    private readonly size: () => Size,
  ) {}

  /** The hand is there; null: nowhere, or off the photo. */
  to(hand: HandAt | null) {
    this.hand = hand;
    if (hand && this.pressed && this.isStill(hand, this.pressed)) return;
    this.pressed = null;
    this.look();
  }

  /** It pressed there: what it picks takes the paint's place, until it goes on. */
  press(hand: HandAt) {
    this.pressed = hand;
    this.clear();
  }

  /** The values changed, or the photo was read: the same place again. */
  again() {
    if (this.pressed) return;
    this.done = '';
    this.look();
  }

  clear() {
    this.done = '';
    this.hide();
  }

  /** Nothing to paint where it asked: not asked of again. */
  private hide() {
    if (usePainted.getState().now?.photoId === this.photoId) paint(null);
    this.letGo();
  }

  close() {
    this.closed = true;
    this.clear();
  }

  private isStill(now: HandAt, then: HandAt) {
    return now.client && then.client
      ? Math.hypot(now.client.x - then.client.x, now.client.y - then.client.y) <
          GONE
      : !now.client && !then.client && same(now.at, then.at);
  }

  private letGo() {
    if (this.mine) renderEngine.selections.letAnswerGo(this.mine);
    this.mine = null;
  }

  /** The pixel the hand is on; null off the photo. */
  private pixel(): XY | null {
    const { width, height } = this.size();
    const at = this.hand?.at;
    if (!at || at.x < 0 || at.y < 0 || at.x >= width || at.y >= height) {
      return null;
    }
    return { x: Math.floor(at.x), y: Math.floor(at.y) };
  }

  private show(answer: KeptAnswer, what: Paint) {
    paint({ photoId: this.photoId, answer, what, size: this.size() });
  }

  private look() {
    const { photoId, thing } = this;
    // An answer that comes after the press finds it picked there already.
    if (this.closed || this.asking || this.pressed) return;
    const at = this.pixel();
    const says = saysOf(photoId, thing);
    if (!at || !says || says.now.state !== 'there') return this.clear();
    const values =
      thing === 'color' || thing === 'people' ? findValues(photoId, thing) : 0;
    const name = `${at.x} ${at.y} ${JSON.stringify(values)}`;
    if (name === this.done) return;
    this.done = name;
    const { kept } = says;
    const { width, height } = this.size();
    const middle = { x: (at.x + 0.5) / width, y: (at.y + 0.5) / height };
    if (thing === 'color') {
      if (kept)
        this.show(kept, {
          kind: 'color',
          ...at,
          ...findValues(photoId, 'color'),
        });
    } else if (thing === 'people' && kept) {
      // Teeth are told by the photo's own colors: they are not painted.
      const parts = findValues(photoId, 'people').parts.filter(
        (part) => part !== 'teeth',
      );
      this.ask(says.told(middle.x, middle.y), (person) => {
        if (person === null || !parts.length) return this.hide();
        this.show(kept, { kind: 'people', person, parts });
      });
    } else if (thing === 'object') {
      this.ask(passObject(photoId, middle), (answer) => {
        if (!answer) return this.hide();
        const before = this.mine;
        this.mine = answer;
        this.show(answer, { kind: 'object' });
        if (before) renderEngine.selections.letAnswerGo(before);
      });
    }
  }

  /** Asks, then uses the answer unless there is nothing to paint any more, then goes on to where the hand is by then. */
  private ask<T extends KeptAnswer | number | null>(
    asked: Promise<T>,
    use: (answer: T) => void,
  ) {
    this.asking = true;
    const { done } = this;
    asked
      .then(
        (answer) => {
          if (!this.closed && this.done === done && this.pixel()) {
            use(answer);
          } else if (answer && typeof answer === 'object') {
            renderEngine.selections.letAnswerGo(answer);
          }
        },
        () => {
          // The photo is being made anew, or the model failed: a press says so.
          if (!this.closed) this.hide();
        },
      )
      .finally(() => {
        this.asking = false;
        this.look();
      });
  }
}
