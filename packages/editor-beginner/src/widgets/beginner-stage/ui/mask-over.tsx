'use client';

import type { MaskStroke } from '@photo/doc';
import {
  cn,
  type Photo,
  useKeepMaskPicture,
  useMaskHeld,
  useMaskPicture,
  usePieces,
  useScreenRatio,
  useStageView,
} from '@photo/editor';
import {
  type KeptAnswer,
  type Paint,
  type PaintSurface,
  renderEngine,
  type Stroke,
} from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  asPainted,
  saysOf,
  useMaskCover,
  useMaskStrokes,
  useReadingOf,
} from '../../../features/area-tools';
import { coverStyle, useCover } from '../../../shared/model/stage/mask-cover';
import { type Over, OverPicture } from '../lib/over-picture';

const NOWHERE = { x: 0, y: 0 };
/** The longest side of all of the mask's paint, under what the stage shows of it, in pixels. */
const WHOLE = 1024;

type Shown = Over & { answer: KeptAnswer; what: Paint };

const NONE: readonly MaskStroke[] = [];

/** What there is to paint of the mask held: its cover, itself, or only the strokes the photo doesn't show yet. */
function useShown(photo: Photo): Shown | null {
  const { covers, hidden, alone } = useMaskCover(photo);
  const strength = useCover((s) => s.strength) / 100;
  const picture = useMaskPicture((s) =>
    s.now?.photoId === photo.id ? s.now : null,
  );
  const { live, fresh } = useMaskStrokes();
  // The pixels strokes that reach only like colors look at.
  const read = useReadingOf(photo.id, 'color')?.state === 'there';
  const waiting = usePieces<MaskStroke>(photo.id);
  if (!picture) return null;
  const { size, plain, some, current } = picture;
  const onTop = [...waiting, ...(live ? [live] : NONE)];
  const base = { size, by: NOWHERE, current };
  const lookOf = (strokes: readonly Stroke[]) => {
    const look = strokes.some(({ autoMask }) => autoMask !== undefined);
    const id = look && read && saysOf(photo.id, 'color')?.kept?.id;
    return id ? { look: id } : {};
  };
  if (!covers && !alone) {
    // Seen as they are painted, until the photo shows what comes of them.
    const strokes = [
      ...fresh.filter((each) => !waiting.includes(each)),
      ...onTop,
    ];
    if (!strokes.length) return null;
    return {
      ...base,
      current: true,
      name: `trace ${JSON.stringify([strength, strokes])}`,
      answer: plain.nothing,
      what: {
        kind: 'mask',
        as: 'cover',
        of: 'shown',
        strength,
        strokes: strokes.map((stroke) => ({
          ...asPainted(stroke),
          erase: false,
        })),
        ...lookOf(strokes.map(asPainted)),
      },
    };
  }
  // On a layer without a mask nothing is covered until it is painted on.
  if (!some && !onTop.length && !alone) return null;
  const first = onTop[0];
  const answer = some
    ? picture.answer
    : first && !first.hide
      ? plain.nothing
      : plain.all;
  const strokes = [...(some ? picture.strokes : []), ...onTop.map(asPainted)];
  const what: Paint = {
    kind: 'mask',
    as: alone ? 'mask' : 'cover',
    of: hidden ? 'hidden' : 'shown',
    strength,
    strokes,
    ...lookOf(strokes),
  };
  return {
    ...base,
    answer,
    what,
    name: `${answer.id} ${JSON.stringify(what)}`,
  };
}

/**
 * The mask that is changed, over the photo: in the person's color, or in
 * black and white. Painted off the window for what the stage shows, what is
 * painted on it with the hand; the photo and its files know nothing of it.
 */
export function MaskOver({ photo, away }: { photo: Photo; away: boolean }) {
  const hold = useMaskHeld(photo.id);
  const on = !!hold && !hold.refining;
  useKeepMaskPicture(photo.id, on);
  return on ? <Painted photo={photo} away={away} /> : null;
}

function Painted({ photo, away }: { photo: Photo; away: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const over = useRef<OverPicture<Shown> | null>(null);
  /** Counts the workers that stopped: their canvases draw no more. */
  const [lives, setLives] = useState(0);
  const shown = useShown(photo);
  const cover = useCover((s) => s.color);
  const view = useStageView((s) => s.views[photo.id]);
  const ratio = useScreenRatio();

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
          draw: (on, { answer, what, size }, edge) => {
            const by = Math.min(1, WHOLE / Math.max(size.width, size.height));
            return own.paint(on, answer, {
              what,
              size,
              view: edge,
              color: getComputedStyle(element).color,
              reach: 1,
              under: {
                width: Math.max(1, Math.round(size.width * by)),
                height: Math.max(1, Math.round(size.height * by)),
              },
            });
          },
          say: (state) => {
            element.dataset.maskOver = state;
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
  }, [photo.id, lives]);

  const name = shown && `${cover} ${shown.current} ${shown.name}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is, by its name, and where the photo is, on which screen
  useLayoutEffect(() => {
    over.current?.want(
      shown && { ...shown, name: `${cover} ${shown.name}` },
      !away,
    );
  }, [photo.id, lives, name, away, view, ratio]);

  const what = shown?.what;
  return (
    <div
      ref={box}
      aria-hidden="true"
      // What it is now, the paint says from then on.
      data-mask-over="none"
      data-as={what?.kind === 'mask' ? what.as : undefined}
      data-of={what?.kind === 'mask' ? what.of : undefined}
      className={cn(
        // Painted past the photo, it is cut where that ends.
        'pointer-events-none absolute inset-0 overflow-hidden',
        away && 'invisible',
      )}
      style={coverStyle(cover)}
    />
  );
}
