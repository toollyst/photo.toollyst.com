'use client';

import {
  cn,
  type Photo,
  useEscape,
  useHeldTool,
  useLinger,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  type PointerEvent as ReactPointerEvent,
  useDeferredValue,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { toolsIn } from '../../../shared/lib/tool-order';
import { useAside } from '../../../shared/lib/use/use-aside';
import { useWindowHeight } from '../../../shared/lib/use/use-layout';
import { useStill } from '../../../shared/lib/use/use-still';
import {
  closeSheet,
  sheetShown,
  toolWithOptions,
  useColumn,
} from '../../../shared/model/column';
import { closeView } from '../../../shared/model/stage/opened-view';
import { Title } from './title';
import { ToolName } from './tool-name';
import { GroupTools, hasGroupTools, MOST_NAMED, Values } from './values';

/** What of the screen it covers. */
const SHARE = 0.4;
/** How long it takes to rise and go, as long as the photo to its new place. */
const RISE_MS = 250;
/** Pulled down this far (of its height), or flung this fast (px a ms), it goes. */
const FAR = 0.25;
const FAST = 0.5;
/** A press that moves less than this, in px, is not a pull. */
const PRESS = 6;

/**
 * Pulls the sheet down by its top: how far it is, and the press that starts
 * it. Followed on the window: a mouse's first move may be off the top.
 */
function usePull(onGone: () => void) {
  const [by, setBy] = useState<number | null>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const { clientY, timeStamp, pointerId, currentTarget } = event;
    const height = currentTarget.parentElement?.offsetHeight ?? 0;
    // Null until it is a pull, and no press of what is under the finger.
    let pulled: number | null = null;
    const move = (at: PointerEvent) => {
      if (at.pointerId !== pointerId) return;
      const down = at.clientY - clientY;
      if (pulled === null && Math.abs(down) < PRESS) return;
      pulled = Math.max(0, down);
      setBy(pulled);
    };
    const end = (at: PointerEvent) => {
      if (at.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setBy(null);
      if (pulled === null) return;
      const press = (click: MouseEvent) => click.stopPropagation();
      window.addEventListener('click', press, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', press, true));
      if (at.type === 'pointercancel') return;
      const speed = pulled / Math.max(1, at.timeStamp - timeStamp);
      if (pulled > height * FAR || speed > FAST) onGone();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  return { by, onPointerDown };
}

/** Asked as the sheet is: nothing here is drawn on the server. */
const isCalm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Whether a phone's sheet is up. On its way up all that is in it is made a
 * piece at a time, the window free between: it would be held up for as long
 * as that takes. With less motion asked for it is there in one, and it goes
 * at once.
 */
export function useSheetShown(photoId: string): boolean {
  const held = useHeldTool(photoId);
  const state = useColumn();
  const isUp = sheetShown(state, held);
  const isMade = useDeferredValue(isUp);
  return isUp && (isMade || isCalm());
}

/**
 * On a phone, what the column has, in a sheet over the dock and the row:
 * the values of what is selected and what can be done with it, or the
 * options of a tool that need more than the row (Crop), then only as tall
 * as they are, but for a list to pick from (LUTs). It covers no part of the photo and dims nothing: what is on
 * the photo is still pressed and dragged, and another thing pressed there
 * shows its own values here. Done, or pulling it down, closes it.
 */
export function ValueSheet({
  photo: now,
  onHeight,
}: {
  photo: Photo;
  /** Told how tall it is, before it is painted. */
  onHeight: (height: number) => void;
}) {
  const t = useT();
  const photo = useStill(now);
  const shown = useSheetShown(photo.id);
  const drawn = useLinger(shown, RISE_MS);
  const held = toolWithOptions(useHeldTool(photo.id));
  // On its way out it is still what it was: Crop put down has none to show.
  const [was, setWas] = useState(held);
  if (shown && was !== held) setWas(held);
  const tool = shown ? held : was;
  const share = Math.round(useWindowHeight() * SHARE);
  const sheet = useRef<HTMLElement>(null);
  const aside = useAside(sheet);
  const close = () => closeSheet(photo.id);
  const { by, onPointerDown } = usePull(close);

  useEscape('form', () => {
    if (!shown) return false;
    // The rest of a tool's options goes before the tool does.
    if (tool?.Row) close();
    if (tool) return !!tool.Row;
    // What is open in it goes back first.
    if (!closeView()) close();
    return true;
  });

  useLayoutEffect(() => {
    if (shown && sheet.current) onHeight(sheet.current.offsetHeight);
  });
  // The keyboard goes where the finger's eye does, and back to what is there.
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (shown) {
      opener.current = document.activeElement;
      sheet.current?.focus({ preventScroll: true });
    } else if (sheet.current?.contains(document.activeElement)) {
      const back = opener.current;
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
    }
  }, [shown]);

  if (!drawn) return null;
  return (
    <aside
      ref={sheet}
      data-column
      tabIndex={-1}
      aria-label={t('Properties')}
      inert={!shown}
      style={{
        height: tool && !tool.inValues ? undefined : share,
        maxHeight: tool?.Row ? share : undefined,
        translate: by === null ? undefined : `0 ${by}px`,
      }}
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl border-t bg-sidebar shadow-panel outline-none',
        by === null &&
          'transition-[translate,opacity] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none starting:translate-y-full',
        !shown && 'translate-y-full',
        aside && 'pointer-events-none opacity-0',
      )}
    >
      <div
        onPointerDown={onPointerDown}
        className="shrink-0 touch-none select-none"
      >
        <span
          aria-hidden="true"
          className="mx-auto mt-2 block h-1 w-9 rounded-full bg-foreground/15"
        />
        <Title
          photo={photo}
          tool={tool}
          tabs={
            !tool || !hasGroupTools(tool) ? null : toolsIn(tool.group).length >
              MOST_NAMED ? (
              <ToolName photoId={photo.id} tool={tool} named />
            ) : (
              <GroupTools photoId={photo.id} tool={tool} />
            )
          }
          end={
            <Button
              variant="ghost"
              size="sm"
              onClick={close}
              className="h-9 px-3 pointer-coarse:h-11"
            >
              {t('Done')}
            </Button>
          }
        />
      </div>
      <Values
        photo={photo}
        tool={tool}
        className="pb-[max(1rem,env(safe-area-inset-bottom))]"
      />
    </aside>
  );
}
