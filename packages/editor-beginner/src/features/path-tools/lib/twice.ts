import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/** Two presses this soon (ms) and near (CSS px) are one pressed twice. */
const TWICE = { soon: 400, mouse: 4, finger: 16 };

/** Tells a press that is the second of two, on the same place of the screen. */
export class Twice {
  private last: { time: number; at: XY } | null = null;

  /** Whether this press is the second; the next is a first again then. */
  press({
    timeStamp: time,
    clientX: x,
    clientY: y,
    pointerType,
  }: {
    timeStamp: number;
    clientX: number;
    clientY: number;
    pointerType: string;
  }): boolean {
    const { last } = this;
    const near = pointerType === 'touch' ? TWICE.finger : TWICE.mouse;
    const second =
      !!last &&
      time - last.time < TWICE.soon &&
      Math.hypot(last.at.x - x, last.at.y - y) <= near;
    this.last = second ? null : { time, at: { x, y } };
    return second;
  }

  /** It was a drag: the next press is a first. */
  forget() {
    this.last = null;
  }
}
