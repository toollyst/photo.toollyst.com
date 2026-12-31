'use client';

import { cn, type Photo, useScreenRatio, useStageView } from '@photo/editor';
import { type PaintSurface, renderEngine } from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { coverStyle, useCover } from '../../../shared/model/stage/mask-cover';
import { type Painted, usePainted } from '../../../shared/model/tools/painted';
import { type Over, OverPicture } from '../lib/over-picture';

const NOWHERE = { x: 0, y: 0 };

/** What a depth is shown in, as this theme has it. */
const depthColorsOf = (element: HTMLElement) => {
  const style = getComputedStyle(element);
  const color = (name: string) => style.getPropertyValue(`--depth-${name}`);
  return { near: color('near'), far: color('far'), sharp: color('sharp') };
};

/** How thick the line where the paint ends is, in CSS px, each side of it. */
const REACH = 1;

/**
 * What a press would select, or how far things are, painted over the photo
 * by a worker: placed
 * here as the line round a selection is. The paint before stays until the
 * next is there.
 */
export function PaintedArea({
  photo,
  away,
}: {
  photo: Photo;
  /** Another picture than the photo's stands on the stage. */
  away: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const over = useRef<OverPicture<Over & Painted> | null>(null);
  /** Counts the workers that stopped: their canvases draw no more. */
  const [lives, setLives] = useState(0);
  const now = usePainted((s) => (s.now?.photoId === photo.id ? s.now : null));
  /** Something was painted: until then there is no canvas for it. */
  const [needed, setNeeded] = useState(false);
  if (now && !needed) setNeeded(true);
  const view = useStageView((s) => s.views[photo.id]);
  const ratio = useScreenRatio();
  const cover = useCover((s) => s.color);

  useEffect(
    () => renderEngine.selections.whenPaintLost(() => setLives((n) => n + 1)),
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: anew once its worker stopped
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !needed) return;
    let surface = null as PaintSurface | null;
    const made = new OverPicture<Over & Painted>(element, (canvases) => {
      surface = renderEngine.selections.paintSurface(canvases);
      const own = surface;
      return {
        draw: async (on, wanted, edge, ratio, rested, over) => {
          const { answer, what, size } = wanted;
          // A stroke under the hand: roughly as it goes, as it will be once it rests.
          const rough = what.kind === 'spread' && !rested;
          const drawn = await own.paint(on, answer, {
            what: rough ? { ...what, rough } : what,
            size,
            view: edge,
            // The app's own colors, as this theme has them.
            color: getComputedStyle(element).color,
            depth: depthColorsOf(element),
            reach: Math.max(1, Math.round(REACH * ratio)),
            over,
          });
          if (drawn) wanted.shown?.();
          return drawn && rough ? 'rough' : drawn;
        },
        say: (state) => {
          element.dataset.painted = state;
        },
        late: () => true,
        goesOn: ({ what }) => what.kind === 'spread',
      };
    });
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
  }, [photo.id, lives, needed]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: where the photo is, and on which screen, too
  useLayoutEffect(() => {
    over.current?.want(
      now && {
        ...now,
        name: `${cover} ${now.name ?? `${now.answer.id} ${JSON.stringify(now.what)}`}`,
        by: NOWHERE,
        current: true,
      },
      !away,
    );
  }, [photo.id, lives, needed, now, cover, away, view, ratio]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      // What it is now, the paint says from then on.
      data-painted="none"
      className={cn(
        'pointer-events-none absolute inset-0',
        away && 'invisible',
      )}
      style={coverStyle(cover)}
    />
  );
}
