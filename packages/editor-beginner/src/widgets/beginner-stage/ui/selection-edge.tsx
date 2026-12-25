'use client';

import {
  cn,
  type Photo,
  pushBetween,
  useProposalCompare,
  useProposalStore,
  useSelectionMask,
  useStageView,
  useUndrawnOf,
} from '@photo/editor';
import { renderEngine } from '@photo/engine';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { noteEdge, useShownEdge } from '../../../shared/model/shown-edge';
import { DrawnLine, OnPicture } from '../../../shared/ui/drawn-line';
import { EdgeLine } from '../lib/edge-line';

const CALM = '(prefers-reduced-motion: reduce)';
const NOWHERE = { x: 0, y: 0 };

const listen = (onChange: () => void) => {
  const query = window.matchMedia(CALM);
  query.addEventListener('change', onChange);
  document.addEventListener('visibilitychange', onChange);
  return () => {
    query.removeEventListener('change', onChange);
    document.removeEventListener('visibilitychange', onChange);
  };
};
/** Whether the line may move: there is someone to see it, who wants motion. */
const useMarches = () =>
  useSyncExternalStore(
    listen,
    () => !document.hidden && !window.matchMedia(CALM).matches,
    () => false,
  );

/**
 * The line round what is selected, over the photo: marching dashes where
 * the selection is half in, as thick and as fast at any zoom. Drawn off the
 * window; here it is only placed. What an agent proposes to select is
 * round its picture, over it. The photo and its files know nothing of it.
 */
export function SelectionEdge({
  photo,
  away,
}: {
  photo: Photo;
  /** Another picture than the photo's stands on the stage. */
  away: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<EdgeLine | null>(null);
  /** Counts the workers that stopped: their canvases draw no more. */
  const [lives, setLives] = useState(0);
  /** Something was selected: until then there is no line, nor canvas or worker for one. */
  const [needed, setNeeded] = useState(false);
  const draft = useProposalStore((s) => s.proposals[photo.id]?.draft) ?? null;
  const looking = useProposalCompare((s) => s.holding);
  const own = useSelectionMask(photo.id, 'photo', photo);
  const proposed = useSelectionMask(photo.id, 'proposal', draft);
  const overDraft = !!draft && !looking;
  const { area } = overDraft ? draft : photo;
  if (area && !needed) setNeeded(true);
  const held = area ? (overDraft ? proposed : own) : null;
  // No line is on its way for it: the one before is not its own.
  const undrawn = !!useUndrawnOf(
    photo.id,
    overDraft ? 'proposal' : 'photo',
    area,
  );
  const view = useStageView((s) => s.views[photo.id]);
  const dragged = useShownEdge((s) =>
    s.dragged?.photoId === photo.id ? s.dragged : null,
  );
  // What was just drawn, until the line of the selection it made is there.
  const drawn = useShownEdge((s) =>
    s.drawn?.photoId === photo.id &&
    s.drawn.area === photo.area &&
    s.round[photo.id] !== s.drawn.area
      ? s.drawn
      : null,
  );
  const marches = useMarches();
  const photoId = photo.id;

  useEffect(
    () => renderEngine.selections.whenLost(() => setLives((n) => n + 1)),
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: anew once its worker stopped
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !needed) return;
    const made = new EdgeLine(element, (area) => noteEdge(photoId, area));
    line.current = made;
    const sizes = new ResizeObserver(() => made.look());
    sizes.observe(element);
    const stage = element.closest('[data-stage]');
    if (stage) sizes.observe(stage);
    return () => {
      sizes.disconnect();
      made.close();
      line.current = null;
      noteEdge(photoId, undefined);
    };
  }, [photoId, lives, needed]);

  const pushed = (held && area && pushBetween(held.area, area)) || NOWHERE;
  const x = pushed.x + (dragged?.x ?? 0);
  const y = pushed.y + (dragged?.y ?? 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: where the photo is, too
  useLayoutEffect(() => {
    if (!area || undrawn) {
      line.current?.want(null, false);
      noteEdge(photoId, undefined);
    } else if (held) {
      // On its way, the line before it stays.
      const { mask } = held;
      const current = held.area === area;
      line.current?.want(
        { area: held.area, mask, by: { x, y }, current },
        !away,
      );
    }
  }, [photoId, lives, needed, area, held, undrawn, x, y, away, view]);

  const shows = !!area && !away && !undrawn;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the new worker is told too
  useEffect(() => {
    line.current?.march(marches && shows);
  }, [lives, needed, marches, shows]);

  return (
    <>
      <div
        ref={box}
        aria-hidden="true"
        // What it is now, `EdgeLine` says from then on.
        data-selection-edge="none"
        className={cn(
          'pointer-events-none absolute inset-0',
          // Over the picture proposed, which is over all else on the photo.
          overDraft && 'z-11',
          !shows && 'invisible',
        )}
      />
      {drawn && shows && !overDraft ? (
        <OnPicture frame={drawn.frame}>
          <DrawnLine d={drawn.d} />
        </OnPicture>
      ) : null}
    </>
  );
}
