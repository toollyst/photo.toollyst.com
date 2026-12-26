'use client';

import {
  cn,
  isModKey,
  isTypingTarget,
  panStage,
  pushSelection,
  selectionHolds,
  useAimedAt,
  useEscape,
  usePieces,
  useStageView,
  useT,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  keysOf,
  pictureUnder,
  pixelAt,
} from '../../../shared/lib/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage-places';
import { FingerLoupe } from '../../../shared/ui/finger-loupe';
import type { XY } from '../lib/box';
import { CURSORS } from '../lib/cursors';
import { changeByKeys, type Held, type KeysHeld } from '../lib/keys';
import { useAreaTools, useShownChange } from '../model/options';

/** Where the next shape would go: the mouse over the photo, or the keyboard's cross. */
export type Hover = {
  /** In pixels of the picture. */
  at: XY;
  keys: Held;
  /** The mouse on the screen; null for the cross. */
  client: XY | null;
};

const ARROWS: Record<string, XY> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
/** With ⇧ the selection goes this many pixels a press, and the cross so many on the screen. */
const FAR = { selection: 10, cross: 20 };
/** What takes the arrow keys itself. */
const OWN_ARROWS =
  '[aria-roledescription], [role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';
/** The cross is kept this far (CSS px) from the stage's edges. */
const EDGE = 24;

const NO_KEYS: Held = { shift: false, alt: false };

/** The middle of a picture's pixel. */
const middleOf = (pixel: number, size: number) =>
  Math.min(size, Math.max(1, Math.floor(pixel) + 1)) - 0.5;

/**
 * What an area tool draws on: the photo and all round it on the stage, as a
 * shape may start past the photo's edge. It has the pointer (what the next
 * shape does to the selection beside it, a move over what is selected), the
 * keys that say so, the arrows that push the selection, and the keyboard's
 * cross: Enter puts it there, the arrows move it, Enter draws with it.
 */
export function AreaSurface({
  photoId,
  frame,
  keys,
  onPress,
  onHover,
  onEnter,
  finds = false,
  paints = false,
  cursor,
  children,
}: {
  photoId: string;
  frame: Size;
  keys: KeysHeld;
  onPress: (event: ReactPointerEvent<HTMLElement>) => void;
  /** The place moved, by the hand, the view or a key; null: nowhere. */
  onHover: (now: Hover | null) => void;
  /** Enter with the cross there. */
  onEnter: (at: XY) => void;
  /** The tool finds what is pressed: on what is selected too, which a drag never pushes. */
  finds?: boolean;
  /** The tool paints on what is selected: a press never pushes it, nor do the arrows. */
  paints?: boolean;
  /** The pointer, in place of the cross that says how the next shape combines. */
  cursor?: string;
  /** What it draws, over the photo. */
  children?: ReactNode;
}) {
  const t = useT();
  const surface = useRef<HTMLButtonElement>(null);
  const [cross, setCross] = useState<XY | null>(null);
  /** The mouse is over what is selected, and a drag would push it. */
  const [over, setOver] = useState(false);
  /** A mouse or a finger is at work here, not the keyboard. */
  const [byHand, setByHand] = useState(false);
  const mouse = useRef<{ client: XY; keys: Held } | null>(null);
  const asking = useRef(false);
  const pieces = usePieces(photoId);
  const waiting = pieces.length > 0;
  const area = useAimedAt(photoId)?.area;
  const view = useStageView((s) => s.views[photoId]);
  const change = useShownChange(photoId);
  const pushes =
    !finds && !paints && !!area && !waiting && change === 'replace';

  useStageFocus(surface);

  /** The mouse's pixel; null when it isn't over the stage. */
  const under = () => {
    const at = mouse.current;
    if (!at || !surface.current) return null;
    const box = pictureUnder(surface.current).getBoundingClientRect();
    return { ...at, at: pixelAt(box, frame, at.client) };
  };

  const look = useEffectEvent(() => {
    const now = under();
    if (!now || !pushes) return setOver(false);
    if (asking.current) return;
    const answer = selectionHolds(photoId, now.at);
    if (typeof answer === 'boolean') return setOver(answer);
    // One at a time: where the mouse is by then is asked next.
    asking.current = true;
    void answer.then((is) => {
      asking.current = false;
      const then = under();
      if (!then) return;
      if (then.at.x === now.at.x && then.at.y === now.at.y) setOver(is);
      else look();
    });
  });
  const hover = useEffectEvent(() => {
    look();
    onHover(
      cross ? { at: cross, keys: NO_KEYS, client: null } : (under() ?? null),
    );
  });

  // The same place on the screen is another on the photo, or means another thing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as any of them changes
  useLayoutEffect(() => hover(), [view, frame, pieces, area, change, cross]);

  // What the keys held make of the next shape.
  useEffect(() => {
    const tell = (held: Held) => {
      keys.shaping(held);
      const keyed = changeByKeys(held);
      if (useAreaTools.getState().keyed !== keyed) {
        useAreaTools.setState({ keyed });
      }
      if (mouse.current) mouse.current = { ...mouse.current, keys: held };
      hover();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Shift' && event.key !== 'Alt') return;
      if (event.type === 'keydown' && isTypingTarget(event.target)) return;
      tell(keysOf(event));
    };
    const letGo = () => tell(NO_KEYS);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      useAreaTools.setState({ keyed: null, drawing: null });
    };
  }, [keys]);

  // The arrows push what is selected, never the layer that is.
  const push = useEffectEvent((event: KeyboardEvent) => {
    const by = ARROWS[event.key];
    if (!by || event.defaultPrevented || event.altKey || isModKey(event)) {
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (event.target instanceof Element && event.target.closest(OWN_ARROWS)) {
      return;
    }
    event.preventDefault();
    if (waiting || cross || paints) return;
    const step = event.shiftKey ? FAR.selection : 1;
    pushSelection(photoId, { x: by.x * step, y: by.y * step });
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => push(event);
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEscape('drag', () => {
    if (!cross) return false;
    setCross(null);
    return true;
  });

  /** The middle of what shows of the photo. */
  const middle = (own: Element): XY => {
    const picture = pictureUnder(own).getBoundingClientRect();
    const stage = (own.closest('[data-stage]') ?? own).getBoundingClientRect();
    const at = pixelAt(picture, frame, {
      x:
        (Math.max(picture.left, stage.left) +
          Math.min(picture.right, stage.right)) /
        2,
      y:
        (Math.max(picture.top, stage.top) +
          Math.min(picture.bottom, stage.bottom)) /
        2,
    });
    return { x: middleOf(at.x, frame.width), y: middleOf(at.y, frame.height) };
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const own = event.currentTarget;
    if (event.key === 'Enter') {
      // The outline waiting is the editor's to close.
      if (!cross && waiting) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (cross) onEnter(cross);
      else setCross(middle(own));
      return;
    }
    const by = ARROWS[event.key];
    if (!cross || !by || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    const picture = pictureUnder(own).getBoundingClientRect();
    const scale = picture.width / frame.width;
    const step = Math.max(
      1,
      Math.round((event.shiftKey ? FAR.cross : 1) / scale),
    );
    const next = {
      x: middleOf(cross.x + by.x * step, frame.width),
      y: middleOf(cross.y + by.y * step, frame.height),
    };
    setCross(next);
    // It stays on the stage: the photo comes along.
    const stage = own.closest('[data-stage]')?.getBoundingClientRect();
    if (!stage) return;
    const left = picture.left + next.x * scale;
    const top = picture.top + next.y * scale;
    const out = (at: number, from: number, to: number) =>
      at < from + EDGE ? from + EDGE - at : at > to - EDGE ? to - EDGE - at : 0;
    const dx = out(left, stage.left, stage.right);
    const dy = out(top, stage.top, stage.bottom);
    if (dx || dy) panStage(photoId, dx, dy);
  };

  return (
    <>
      <button
        ref={surface}
        type="button"
        data-area-stage
        aria-label={
          finds
            ? t('Pick on the photo')
            : paints
              ? t('Paint on the photo')
              : t('Draw on the photo')
        }
        aria-description={
          finds
            ? t(
                'Enter puts a cross on the photo, and Enter again picks what is there. The arrow keys move it.',
              )
            : t(
                'Enter puts a cross on the photo and draws with it. The arrow keys move it.',
              )
        }
        style={{ cursor: over ? 'move' : (cursor ?? CURSORS[change]) }}
        className="peer absolute -inset-[100vmax] touch-none appearance-none bg-transparent outline-none select-none"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.focus({ preventScroll: true });
          mouse.current = null;
          setCross(null);
          setByHand(true);
          onPress(event);
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'touch' || event.buttons) return;
          setByHand(true);
          mouse.current = {
            client: { x: event.clientX, y: event.clientY },
            keys: keysOf(event),
          };
          hover();
        }}
        onPointerUp={(event) => {
          if (event.pointerType === 'touch' || event.buttons) return;
          // Let go of, it is over the photo still.
          mouse.current = {
            client: { x: event.clientX, y: event.clientY },
            keys: keysOf(event),
          };
          hover();
        }}
        onPointerLeave={() => {
          mouse.current = null;
          hover();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          if (event.key === 'Tab') setByHand(false);
        }}
      />
      {/* Where the keyboard is; in a hand's way, it isn't said. */}
      {byHand ? null : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xs peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        />
      )}
      {children}
      <FingerLoupe photoId={photoId} />
      {cross ? <Cross at={cross} frame={frame} /> : null}
    </>
  );
}

const ARM = 'absolute bg-white shadow-[0_0_0_1px_black]';

function Cross({ at, frame }: { at: XY; frame: Size }) {
  return (
    <span
      aria-hidden="true"
      data-area-cross
      style={{
        left: `${(at.x / frame.width) * 100}%`,
        top: `${(at.y / frame.height) * 100}%`,
      }}
      className="pointer-events-none absolute size-6 -translate-1/2"
    >
      <span className={cn(ARM, 'top-0 left-2.75 h-2 w-0.5')} />
      <span className={cn(ARM, 'bottom-0 left-2.75 h-2 w-0.5')} />
      <span className={cn(ARM, 'top-2.75 left-0 h-0.5 w-2')} />
      <span className={cn(ARM, 'top-2.75 right-0 h-0.5 w-2')} />
    </span>
  );
}
