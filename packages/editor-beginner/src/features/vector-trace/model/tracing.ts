import type { PhotoDocument, TraceRequest } from '@photo/doc';
import { type Photo, shapesOfPhoto, tracedLook } from '@photo/editor';
import {
  isTraceStopped,
  stableStringify,
  type TracedPicture,
} from '@photo/engine';
import { create } from 'zustand';

import {
  type Look,
  lookOver,
  useLooks,
} from '../../../shared/model/stage/looks';

/*
 * A trace that is looked at before it is put on: worked out anew as what is
 * asked for changes, and what Apply puts on is what is seen, never worked
 * out a second time.
 */

type Asked = Pick<PhotoDocument, 'steps' | 'groups'> & {
  photoId: string;
  request: TraceRequest;
  /** The same asks for the same shapes, of a photo that is the same. */
  key: string;
};

type Tracing = {
  asked: Asked;
  /** The last one done, of what was asked for before while another is worked out; null: none yet, or nothing to trace. */
  done: { of: Asked; traced: TracedPicture; look: Look } | null;
  /** What it is doing (English); null when it is over. */
  doing: string | null;
  /** It could not be traced. */
  failed: boolean;
};

export const useTracing = create<{ now: Tracing | null }>(() => ({
  now: null,
}));

const change = (to: Partial<Tracing>) =>
  useTracing.setState(({ now }) => (now ? { now: { ...now, ...to } } : {}));

const isSame = (a: Asked, b: Asked | undefined) =>
  a.photoId === b?.photoId &&
  a.key === b.key &&
  a.steps === b.steps &&
  a.groups === b.groups;

/** One that is over this soon is let finish, so a drag is followed; a longer one stops for the next. */
const LET_FINISH_MS = 400;

let running: { stop: AbortController; began: number } | null = null;
let waiting: ReturnType<typeof setTimeout> | undefined;
let looks = 0;

/** Traces what is asked for, one at a time, only the last of what is asked meanwhile. */
async function work() {
  if (running) return;
  for (;;) {
    const asked = useTracing.getState().now?.asked;
    const { done, failed } = useTracing.getState().now ?? {};
    if (!asked || isSame(asked, done?.of) || failed) return;
    const stop = new AbortController();
    running = { stop, began: performance.now() };
    const mine = () => useTracing.getState().now?.asked === asked;
    try {
      const traced = await shapesOfPhoto(asked.photoId, asked.request, {
        signal: stop.signal,
        status: (doing) => mine() && change({ doing }),
      });
      if (useTracing.getState().now) {
        const look = traced && lookOf(asked.photoId, traced);
        change({
          done: traced && look && { of: asked, traced, look },
          ...(mine() ? { doing: null, failed: !traced } : {}),
        });
        lookOver(look);
      }
    } catch (error) {
      if (mine() && !isTraceStopped(error)) {
        change({ doing: null, failed: true });
      }
    } finally {
      clearTimeout(waiting);
      running = null;
    }
  }
}

const lookOf = (photoId: string, traced: TracedPicture): Look => ({
  photoId,
  key: `trace:${++looks}`,
  near: true,
  make: (photo) => tracedLook(photo, traced),
});

/** Asks for the photo traced so; what was asked for before gives way. */
export function askTrace(photo: Photo, request: TraceRequest) {
  const { id: photoId, steps, groups } = photo;
  const asked = { photoId, steps, groups, request, key: keyOf(request) };
  const { now } = useTracing.getState();
  if (now && isSame(asked, now.asked)) return;
  const kept = now?.done?.of.photoId === photoId ? now.done : null;
  useTracing.setState({
    now: {
      asked,
      done: kept,
      doing: isSame(asked, kept?.of) ? null : 'Tracing the image…',
      failed: false,
    },
  });
  if (running) {
    const { stop, began } = running;
    clearTimeout(waiting);
    waiting = setTimeout(
      () => stop.abort(),
      Math.max(0, began + LET_FINISH_MS - performance.now()),
    );
  }
  void work();
}

const keyOf = (request: TraceRequest) => stableStringify(request);

/** It is left: nothing is traced or looked at any more. */
export function leaveTrace() {
  const look = useTracing.getState().now?.done?.look;
  useTracing.setState({ now: null });
  running?.stop.abort();
  if (look && useLooks.getState().over === look) lookOver(null);
}

/** The shapes of what is asked for now, once they are there; null when there are none, or it was left. */
export function shapesAskedFor(): Promise<Tracing['done']> {
  return new Promise((resolve) => {
    const settled = () => {
      const { now } = useTracing.getState();
      if (now?.doing) return false;
      resolve(now && !now.failed ? now.done : null);
      return true;
    };
    if (settled()) return;
    const stop = useTracing.subscribe(() => settled() && stop());
  });
}
