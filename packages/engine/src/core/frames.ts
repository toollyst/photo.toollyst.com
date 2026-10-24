/*
 * Frames of an animation, as Photoshop's frame animation keeps them: each
 * how long it shows and how it differs from the document (a layer hidden
 * or shown, moved, more or less opaque). Pure.
 */

/** How a layer (a step or a layer's group, by id) differs in a frame. */
export type FrameChange = {
  id: string;
  /** Hidden (true) or shown (false); left out, as the document has it. */
  hidden?: boolean;
  /** Moved across and down, in 0–1 units of the picture. */
  dx?: number;
  dy?: number;
  /** Its opacity in this frame, 0–100. */
  opacity?: number;
};

export type AnimationFrame = {
  /** How long it shows, in milliseconds. */
  delay: number;
  changes: FrameChange[];
};

/** GIF counts in hundredths of a second: 10 ms is the shortest it keeps. */
export const MIN_DELAY = 10;
export const MAX_DELAY = 60_000;

const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n);
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** A change as kept: an id, and only the fields it sets. */
function cleanChange(value: unknown): FrameChange | null {
  if (!value || typeof value !== 'object') return null;
  const { id, hidden, dx, dy, opacity } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !id || id.length > 64) return null;
  const change: FrameChange = { id };
  if (typeof hidden === 'boolean') change.hidden = hidden;
  if (finite(dx) && dx) change.dx = round4(Math.min(4, Math.max(-4, dx)));
  if (finite(dy) && dy) change.dy = round4(Math.min(4, Math.max(-4, dy)));
  if (finite(opacity)) {
    change.opacity = Math.round(Math.min(100, Math.max(0, opacity)));
  }
  return change;
}

/**
 * Each frame as kept, by the frame given and by itself: a frame already
 * cleaned is not cleaned again, so an edit of one frame of thousands
 * copies none of the others. Frames are never changed in place; an edit
 * makes a new one.
 */
const cleaned = new WeakMap<object, AnimationFrame>();

/**
 * Frames as the prop keeps them: delays in range, one change a layer. As
 * many as there are; the same array when every frame is kept as it is.
 */
export function normalizeFrames(value: readonly unknown[]): AnimationFrame[] {
  let same = true;
  const frames = value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      same = false;
      return [];
    }
    const known = cleaned.get(item);
    if (known) {
      if (known !== item) same = false;
      return [known];
    }
    same = false;
    const { delay, changes } = item as Record<string, unknown>;
    const byId = new Map<string, FrameChange>();
    for (const each of Array.isArray(changes) ? changes : []) {
      const change = cleanChange(each);
      if (change) byId.set(change.id, { ...byId.get(change.id), ...change });
    }
    const frame: AnimationFrame = {
      delay: Math.round(
        Math.min(MAX_DELAY, Math.max(MIN_DELAY, finite(delay) ? delay : 500)),
      ),
      changes: [...byId.values()],
    };
    cleaned.set(item, frame);
    cleaned.set(frame, frame);
    return [frame];
  });
  return same ? (value as AnimationFrame[]) : frames;
}
