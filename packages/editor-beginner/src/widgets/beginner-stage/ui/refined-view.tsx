'use client';

import { edgeNow } from '@photo/doc';
import {
  drawWithViews,
  type HeldMask,
  type LiveEdge,
  type Photo,
  paintEdgeView,
  useEdgeHand,
  useKeepEdge,
  useScreenRatio,
  useShownName,
  useStageView,
} from '@photo/editor';
import {
  type EdgePaint,
  type EdgeShown,
  type PaintSurface,
  renderEngine,
  type Size,
} from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { coverStyle, useCover } from '../../../shared/model/stage/mask-cover';
import { type Over, OverPicture } from '../lib/over-picture';

type Shown = Over & { shown: EdgeShown; as: EdgePaint; fringe: number };

const NOWHERE = { x: 0, y: 0 };
/** The longest side of all of the photo's paint, under what the stage shows of it, in pixels. */
const WHOLE = 1024;

/** How large all of it is painted under a view. */
const smallOf = ({ width, height }: Size) => {
  const by = Math.min(1, WHOLE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * by)),
    height: Math.max(1, Math.round(height * by)),
  };
};

/**
 * What is selected, shown over the photo while its edge is refined: what is
 * not under a color, black or white, or the mask itself. Drawn off the
 * window for what the stage shows, following the hand; the photo and its
 * files know nothing of it.
 */
export function RefinedView({
  photo,
  as,
  held,
  live,
  before,
  away,
}: {
  photo: Photo;
  as: EdgePaint;
  /** The whole mask as last worked out. */
  held: HeldMask | null;
  /** The edge as a hand has it now, until the whole is of it. */
  live: LiveEdge | null;
  /** It is the edge before any refining. */
  before: boolean;
  away: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const over = useRef<OverPicture<Shown> | null>(null);
  /** Counts the workers that stopped: their canvases draw no more. */
  const [lives, setLives] = useState(0);
  const view = useStageView((s) => s.views[photo.id]);
  const ratio = useScreenRatio();
  const cover = useCover((s) => s.color);
  const { id, area } = photo;
  const picture = useShownName(photo);
  // On white and black it is as it comes out, the old color gone from its edge.
  const fringe =
    area && !before && (as === 'white' || as === 'black')
      ? edgeNow(area).decontaminate
      : 0;

  useEffect(
    () => renderEngine.selections.whenPaintLost(() => setLives((n) => n + 1)),
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: anew once its worker stopped
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    let surface = null as PaintSurface | null;
    const made = new OverPicture<Shown>(
      element,
      (canvases) => {
        surface = renderEngine.selections.paintSurface(canvases);
        const own = surface;
        return {
          draw: (on, { name, shown, as, size, fringe }, edge, _, rested) =>
            paintEdgeView(
              own,
              on,
              id,
              size,
              {
                shown,
                view: edge,
                as,
                fringe,
                color: getComputedStyle(element).color,
                under: { name, ...smallOf(size) },
              },
              rested,
            ),
          say: (state) => {
            element.dataset.refinedView = state;
          },
          late: () => true,
        };
      },
      { whole: true },
    );
    over.current = made;
    const sizes = new ResizeObserver(() => made.look());
    sizes.observe(element);
    const stage = element.closest('[data-stage]');
    if (stage) sizes.observe(stage);
    return () => {
      sizes.disconnect();
      made.close();
      surface?.close();
      over.current = null;
    };
  }, [id, lives]);

  // Before what asks for the whole mask below: it is drawn for views only while they are kept.
  useKeepEdge(id, true);
  const kept = useEdgeHand((s) => s.kept[id]?.id);
  const current = held?.area === area ? held : null;
  const whole =
    current && kept !== undefined && current.views === kept
      ? current.mask
      : null;
  // The whole mask was drawn before the edge was kept for views: again, with them.
  const without = !!current && kept !== undefined && current.views !== kept;
  useEffect(() => {
    if (without) drawWithViews(id);
  }, [without, id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: where the photo is, and on which screen, too
  useLayoutEffect(() => {
    if (!area) return over.current?.want(null, false);
    const now = live
      ? { name: live.name, shown: live.shown, size: live.size }
      : whole && {
          name: `whole ${whole.id}`,
          shown: { kind: 'whole' } as const,
          size: whole,
        };
    // Until either is there, what was shown stays.
    if (!now) return;
    over.current?.want(
      {
        ...now,
        name: `${as} ${cover} ${fringe && `${fringe} ${picture}`} ${now.name}`,
        as,
        fringe,
        by: NOWHERE,
        current: true,
      },
      !away,
    );
  }, [
    id,
    lives,
    area,
    live,
    whole,
    as,
    fringe,
    picture,
    cover,
    away,
    view,
    ratio,
  ]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      data-refined-view="none"
      data-as={as}
      // Of the edge as a hand has it, for the stage alone, until the whole is there.
      data-live={live ? '' : undefined}
      className={
        away
          ? 'invisible'
          : // Painted past the photo, it is cut where that ends.
            'pointer-events-none absolute inset-0 overflow-hidden'
      }
      style={coverStyle(cover)}
    />
  );
}
