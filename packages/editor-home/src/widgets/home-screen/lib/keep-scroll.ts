/** What `keepScroll` needs of the element that scrolls. */
export interface Scroller {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  addEventListener(
    type: string,
    listener: () => void,
    options?: { passive?: boolean },
  ): void;
  removeEventListener(type: string, listener: () => void): void;
}

/** What says the person moves the scroller by hand. */
const HAND = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/**
 * Keeps a scroller at the place the person left it (Home again after a
 * photo: `at`), through what the layout does meanwhile. The place is put
 * back once the content leaves room for it, which may be later than the
 * scroller is there (cards still coming), and again after the layout takes
 * the room away for a while (Recent read again, the scroller hidden): the
 * browser's clamp is not the person's scroll. A scroll that isn't a clamp
 * (a hand, a script) is the new place.
 *
 * Call `settle` when the content or the scroller changes size (a
 * ResizeObserver, before the frame paints); `stop` says the place to come
 * back to.
 */
export function keepScroll(scroller: Scroller, at: number) {
  let place = at;
  /** Where this put the scroller, until its scroll event comes. */
  let ours: number | null = null;
  /** The room was less than the place, the last time the layout changed. */
  let short = false;
  /** The person moved it by hand since the layout last changed. */
  let byHand = false;

  // No box (hidden): no room and no place to read.
  const laidOut = () => scroller.clientHeight > 0;
  const room = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);

  const settle = () => {
    if (!laidOut()) return;
    byHand = false;
    const most = room();
    short = most < place - 1;
    const target = Math.min(place, most);
    if (Math.abs(scroller.scrollTop - target) < 1) return;
    scroller.scrollTop = target;
    ours = scroller.scrollTop;
  };

  const onScroll = () => {
    const mine = ours;
    ours = null;
    if (!laidOut()) return;
    const top = scroller.scrollTop;
    if (mine !== null && Math.abs(top - mine) < 1) return;
    // Pushed up by the layout taking room away: still the place to keep.
    const clamped = !byHand && top < place - 1 && (short || room() < place - 1);
    if (!clamped) place = top;
  };
  const onHand = () => {
    byHand = true;
  };

  // Only listening: the scroll is never held up waiting for these.
  const passive = { passive: true };
  scroller.addEventListener('scroll', onScroll, passive);
  for (const type of HAND) scroller.addEventListener(type, onHand, passive);
  settle();

  return {
    settle,
    /** Stops keeping it; the place to come back to. */
    stop(): number {
      scroller.removeEventListener('scroll', onScroll);
      for (const type of HAND) scroller.removeEventListener(type, onHand);
      return place;
    },
  };
}
