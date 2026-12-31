'use client';

import {
  cn,
  frameSide,
  type Photo,
  type StageImage,
  useScreenRatio,
  useStageView,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { coverStyle, useCover } from '../../../shared/model/stage/mask-cover';
import { type Bending, useBending } from '../../../shared/model/tools/bending';
import { useStrokes } from '../../../shared/model/tools/strokes';
import { BentScreen } from '../lib/bent-screen';
import { placedView } from '../lib/over-place';
import { useStill } from '../lib/use-still';

/** How strong the color of what is held where it is is. */
const TINT = 45;
/** So far past the stage, in CSS px, what is pulled onto it is there. */
const PAST = 160;

/**
 * The photo as a hand bends it, over the stage's picture: liquify, pins and
 * planes tell what it is bent by (`shared/model/tools/bending.ts`), and it stands
 * there from the first move until the photo itself is drawn so.
 */
export function BentOver({
  photo,
  image,
  size,
  away,
}: {
  photo: Photo;
  /** What the stage shows under it. */
  image: StageImage;
  /** The photo's size as shown, in its own pixels. */
  size: Size;
  /** Another picture stands on the stage. */
  away: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef<HTMLCanvasElement>(null);
  const screen = useRef<BentScreen | null>(null);
  const now = useBending((s) => s[photo.id]);
  const bent = useStrokes((s) => !!s[photo.id]?.bent);
  // Put down before the photo is drawn so: it stands until then.
  const [last, setLast] = useState<{ of: string; bending: Bending }>();
  if (now && last?.bending !== now) setLast({ of: photo.id, bending: now });
  const kept = bent && last?.of === photo.id ? last.bending : null;
  const bending = now ?? kept;
  const view = useStageView((s) => s.views[photo.id]);
  const ratio = useScreenRatio();
  const cover = useCover((s) => s.color);
  const { width, height } = size;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another view is another size
  const sideNow = useCallback(() => {
    const box = canvas.current?.parentElement?.getBoundingClientRect();
    return frameSide(box ?? { width, height }, ratio, Math.max(width, height));
  }, [view, ratio, width, height]);
  const still = useStill(photo, image, bending, bent, sideNow);
  const some = !!bending;
  const hand = bending?.hand ?? null;
  const shows = !away && (!!now?.hand || bent);

  const place = useRef(() => {});
  const wasOf = useRef<Bending | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: where the photo is, too
  useLayoutEffect(() => {
    place.current = () => {
      const box = canvas.current?.parentElement;
      const stage = box?.closest('[data-stage]');
      if (!canvas.current || !held.current || !box || !stage) return;
      if (!bending || away) {
        screen.current?.show(false);
        return;
      }
      if (!still) return;
      const { left, top } = stage.getBoundingClientRect();
      const placed = placedView(
        {
          picture: box.getBoundingClientRect(),
          stage: {
            left: left - PAST,
            top: top - PAST,
            width: stage.clientWidth + 2 * PAST,
            height: stage.clientHeight + 2 * PAST,
          },
          ratio,
        },
        { width, height },
      );
      if (!placed) return;
      screen.current ??= new BentScreen(canvas.current, held.current);
      const { current } = screen;
      const { within } = bending;
      current.look(
        still,
        within,
        { ...placed, size: { width, height } },
        `${still.id} ${width} ${height} ${JSON.stringify(placed.edge)} ${within ? coverId(within) : ''}`,
      );
      const { color } = getComputedStyle(box);
      const before = wasOf.current;
      wasOf.current = bending;
      current.bend(
        {
          bend: bending.bend,
          moving: hand === 'moves',
          tint: bending.marks
            ? `color-mix(in srgb, ${color} ${TINT}%, transparent)`
            : null,
        },
        bending.over,
        !hand && !bent && before !== bending,
      );
      current.show(shows);
    };
    place.current();
  }, [
    bending,
    still,
    view,
    ratio,
    cover,
    width,
    height,
    away,
    hand,
    bent,
    shows,
  ]);
  useEffect(() => {
    const box = canvas.current?.parentElement;
    if (!some || !box) return;
    const stage = box.closest('[data-stage]');
    const sizes = new ResizeObserver(() => place.current());
    sizes.observe(box);
    if (stage) sizes.observe(stage);
    return () => sizes.disconnect();
  }, [some]);
  useEffect(() => {
    if (!some) return;
    return () => {
      screen.current?.close();
      screen.current = null;
    };
  }, [some]);

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0',
        (away || !some) && 'invisible',
      )}
      style={coverStyle(cover)}
    >
      <canvas
        ref={canvas}
        className="absolute"
        style={{ visibility: 'hidden' }}
      />
      <canvas
        ref={held}
        data-held-over
        className="absolute inset-0 size-full"
        style={{ visibility: 'hidden' }}
      />
    </div>
  );
}

const covers = new WeakMap<object, number>();
let nextCover = 1;
/** What tells one cover from another. */
function coverId(cover: object): number {
  const id = covers.get(cover) ?? nextCover++;
  covers.set(cover, id);
  return id;
}
