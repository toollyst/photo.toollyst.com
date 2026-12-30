import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/** What is there while something is held down, and gone as it is let go. */
export type Hold = {
  /** It may become one: what it shows is got ready. */
  ready: () => void;
  /** It is one: what it shows is there. */
  show: () => void;
  /** Let go, or the finger scrolls. */
  end: () => void;
};

/** What a press may become; null when it is a press and no more. */
type MakeHold = () => Hold | null;

/** Pressed this long, what a hold shows is got ready: a quick press asks for nothing. */
const READY_MS = 100;
/** Pressed this long, it is a hold and no press. */
const HOLD_MS = 250;

/** What makes a hold of each element that can be held, for the keys. */
const holds = new WeakMap<Element, MakeHold>();

/** On what can be held: `useHold`. */
const HOLDS = 'data-holds';

/** The presses on one element. */
function presses(get: () => MakeHold | undefined) {
  /** Ends the one on now. */
  let leave: (() => void) | null = null;
  /** The last was a hold: the click it ends with is no press. */
  let held = false;
  return {
    down(event: PointerEvent) {
      held = false;
      leave?.();
      if (event.button !== 0 || !event.isPrimary) return;
      const hold = get()?.();
      if (!hold) return;
      const { pointerId, timeStamp } = event;
      const ready = setTimeout(hold.ready, READY_MS);
      const show = setTimeout(() => {
        held = true;
        hold.show();
      }, HOLD_MS);
      const end = (up?: Event) => {
        if (up && 'pointerId' in up && up.pointerId !== pointerId) return;
        // Let go before a busy window came to show it: no press all the same.
        if (up?.type === 'pointerup' && up.timeStamp - timeStamp >= HOLD_MS) {
          held = true;
        }
        clearTimeout(ready);
        clearTimeout(show);
        window.removeEventListener('pointerup', end, true);
        // A finger that scrolls: the browser takes it over.
        window.removeEventListener('pointercancel', end, true);
        window.removeEventListener('blur', end);
        leave = null;
        hold.end();
      };
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
      window.addEventListener('blur', end);
      leave = end;
    },
    click(event: MouseEvent) {
      // The keys' own click has no press before it.
      if (held && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
      held = false;
    },
    leave: () => leave?.(),
  };
}

/** No menu of a long press, and no text selected by it. */
const noMenu = (event: Event) => event.preventDefault();

/**
 * For an element that can be held down as well as pressed: `make` says what
 * a hold of it is as it is pressed. Held for a moment, that shows until it
 * is let go, and the press does nothing else; a quick press is what it
 * always was. Spread on the element, its `ref` too.
 */
export function useHold(make: MakeHold | undefined) {
  const latest = useRef(make);
  useLayoutEffect(() => {
    latest.current = make;
  });
  const [press] = useState(() => presses(() => latest.current));
  const [element, setElement] = useState<HTMLElement | null>(null);
  const can = !!make;
  useEffect(() => {
    if (!element || !can) return;
    holds.set(element, () => latest.current?.() ?? null);
    element.addEventListener('contextmenu', noMenu);
    return () => {
      holds.delete(element);
      element.removeEventListener('contextmenu', noMenu);
    };
  }, [element, can]);
  // Gone while it is held.
  useEffect(() => press.leave, [press]);
  return {
    ref: setElement,
    onPointerDown: press.down,
    onClickCapture: press.click,
    ...(can ? { [HOLDS]: '' } : {}),
  };
}

/** The classes of an element that can be held: a finger's long press selects nothing. */
export const HELD_CLASS = 'select-none [-webkit-touch-callout:none]';

/**
 * What holding would show of the value an element is part of: its own name,
 * or the nearest one beside it, of several (a color, a range) the one that
 * is on. For a key held in place of the name.
 */
export function holdNear(element: Element | null): Hold | null {
  for (let at = element; at; at = at.parentElement) {
    const near = at.matches(`[${HOLDS}]`)
      ? at
      : (at.querySelector(`[${HOLDS}][aria-pressed="true"]`) ??
        at.querySelector(`[${HOLDS}]`));
    if (near) return holds.get(near)?.() ?? null;
  }
  return null;
}
