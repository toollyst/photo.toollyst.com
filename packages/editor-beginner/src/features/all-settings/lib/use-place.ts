import {
  type CSSProperties,
  type RefObject,
  useLayoutEffect,
  useState,
} from 'react';

/** The least room kept between the panel and the stage's sides, in px. */
const EDGE = 12;
/** Between the panel and what it opens beside, in px. */
const GAP = 14;
/** The least height the panel takes, room or not, in px. */
const LEAST = 180;
/** The height it would like, room allowing, in px: it moves up for it. */
const WANTED = 560;

/**
 * Where a panel opens in place. `item`: beside what is selected and its
 * bar (its parent is the item's box on the photo), on the right, else the
 * left; when the bar is too wide for that, beside the item alone and above
 * or below the bar; on a narrow stage, over or under the item and its bar;
 * else as near as the stage allows. Level with the
 * item's top, or higher to be tall enough, never past the dock. `above`: over its parent,
 * the bar, up to the stage's top.
 */
export type Place = 'item' | 'above';

type Rect = { left: number; top: number; right: number; bottom: number };

/** The editor's stage, and how low a panel may reach: the dock's top. */
function roomOf(panel: HTMLElement): Rect {
  const stage = (
    panel.closest('[data-stage]') ?? document.querySelector('[data-stage]')
  )?.getBoundingClientRect() ?? {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  const dock = document.querySelector('[data-dock]')?.getBoundingClientRect();
  return {
    left: stage.left + EDGE,
    top: stage.top + EDGE,
    right: stage.right - EDGE,
    bottom: Math.min(stage.bottom, dock ? dock.top - GAP : stage.bottom),
  };
}

/** The selected item's bar, on the panel's stage. */
const barOf = (panel: HTMLElement) =>
  (panel.closest('[data-stage]') ?? document)
    .querySelector('[data-bar]')
    ?.getBoundingClientRect();

/** The panel's place (`left`, `top` in its parent) and greatest height. */
function placeOf(at: Place, panel: HTMLElement): CSSProperties {
  const parent = panel.offsetParent?.getBoundingClientRect();
  if (!parent) return {};
  const room = roomOf(panel);
  const width = panel.offsetWidth;
  if (at === 'above') {
    const middle = parent.left + parent.width / 2 - width / 2;
    const left = Math.min(Math.max(middle, room.left), room.right - width);
    return {
      left: left - parent.left,
      bottom: parent.height + 8,
      maxHeight: Math.max(LEAST, parent.top - 8 - room.top),
    };
  }
  // The item and its bar, kept clear: beside both, full height; else
  // beside the item alone, on the side of it away from the bar.
  const bar = barOf(panel);
  const clear = {
    left: Math.min(parent.left, bar?.left ?? parent.left),
    right: Math.max(parent.right, bar?.right ?? parent.right),
  };
  const band =
    !bar || bar.top >= parent.top
      ? {
          top: room.top,
          bottom: Math.min(room.bottom, (bar?.top ?? room.bottom) - GAP),
        }
      : { top: Math.max(room.top, bar.bottom + GAP), bottom: room.bottom };
  const beside = (
    from: { left: number; right: number },
    span: { top: number; bottom: number },
  ): CSSProperties | null => {
    const left =
      from.right + GAP + width <= room.right
        ? from.right + GAP
        : from.left - GAP - width >= room.left
          ? from.left - GAP - width
          : null;
    if (left === null || span.bottom - span.top < LEAST) return null;
    const tall = Math.min(WANTED, span.bottom - span.top);
    const top = Math.max(span.top, Math.min(parent.top, span.bottom - tall));
    return {
      left: left - parent.left,
      top: top - parent.top,
      maxHeight: span.bottom - top,
    };
  };
  // Too narrow for either: over or under the item and its bar, whichever
  // has more room, in line with them.
  const stacked = (): CSSProperties | null => {
    const upper = Math.min(parent.top, bar?.top ?? parent.top) - GAP;
    const lower = Math.max(parent.bottom, bar?.bottom ?? parent.bottom) + GAP;
    const middle = (clear.left + clear.right) / 2 - width / 2;
    const left = Math.min(Math.max(middle, room.left), room.right - width);
    if (room.bottom - lower >= upper - room.top) {
      if (room.bottom - lower < LEAST) return null;
      return {
        left: left - parent.left,
        top: lower - parent.top,
        maxHeight: Math.min(WANTED, room.bottom - lower),
      };
    }
    if (upper - room.top < LEAST) return null;
    return {
      left: left - parent.left,
      bottom: parent.bottom - upper,
      maxHeight: Math.min(WANTED, upper - room.top),
    };
  };
  const top = Math.max(
    room.top,
    Math.min(
      parent.top,
      room.bottom - Math.max(Math.min(WANTED, room.bottom - room.top), LEAST),
    ),
  );
  return (
    beside(clear, room) ??
    beside(parent, band) ??
    stacked() ?? {
      left: Math.max(room.left, room.right - width) - parent.left,
      top: top - parent.top,
      maxHeight: Math.max(LEAST, room.bottom - top),
    }
  );
}

const same = (a: CSSProperties, b: CSSProperties) =>
  (['left', 'top', 'bottom', 'maxHeight'] as const).every(
    (key) =>
      Math.abs(Number(a[key] ?? Number.NaN) - Number(b[key] ?? Number.NaN)) <
        0.5 ||
      (a[key] === undefined && b[key] === undefined),
  );

/**
 * Where a panel that opens in place fits (`Place`), measured before the
 * paint, after every render (the item moves, the view zooms) and when the
 * window changes.
 */
export function usePlace(
  ref: RefObject<HTMLElement | null>,
  at: Place,
  open: boolean,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const [resized, setResized] = useState(0);

  useLayoutEffect(() => {
    if (!open) return;
    const onResize = () => setResized((n) => n + 1);
    window.addEventListener('resize', onResize);
    // The bar and the dock change size on their own (a font arrives).
    const observer = new ResizeObserver(onResize);
    for (const each of document.querySelectorAll('[data-bar], [data-dock]'))
      observer.observe(each);
    return () => {
      window.removeEventListener('resize', onResize);
      observer.disconnect();
    };
  }, [open]);

  useLayoutEffect(() => {
    void resized;
    const panel = ref.current;
    if (!open || !panel) return;
    const next = placeOf(at, panel);
    if (!same(next, style) || style.visibility) setStyle(next);
  });

  return style;
}
