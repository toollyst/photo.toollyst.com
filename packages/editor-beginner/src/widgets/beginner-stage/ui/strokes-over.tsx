'use client';

import {
  cn,
  type Photo,
  type StageImage,
  usePieces,
  useScreenRatio,
  useShownPixels,
  useStageView,
} from '@photo/editor';
import {
  OnScreen,
  renderEngine,
  type Size,
  type StrokeOnScreen,
} from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { picturePart } from '../../../shared/lib/stage/picture-part';
import { coverStyle, useCover } from '../../../shared/model/stage/mask-cover';
import {
  placeStrokes,
  showStrokes,
  useStrokes,
} from '../../../shared/model/tools/strokes';
import { placedView, styleOf } from '../lib/over-place';

/** How strong the tint of a stroke is, and of its margin. */
const TINT = { full: 55, pale: 25 } as const;

/** The pixels strokes are worked out from: those the stage shows, or of a photo it shows by its file, the worker's. */
function useBase(photo: Photo, image: StageImage, on: boolean) {
  const shown = useShownPixels((s) => s[photo.id]?.bitmap ?? null);
  const byFile = !!image.url;
  const [file, setFile] = useState<{ id: string; bitmap: ImageBitmap } | null>(
    null,
  );
  const wanted = on && byFile && file?.id !== photo.id;
  const { id, source } = photo;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    // The worker may not have it yet: it is what the first run opens.
    void renderEngine.open(id, source.blob);
    renderEngine.frame(id, 'source').then(
      (bitmap) => {
        if (gone) bitmap.close();
        else setFile({ id, bitmap });
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [wanted, id, source]);
  useEffect(() => () => file?.bitmap.close(), [file]);
  // Kept while a tool may paint: not another copy for each stroke.
  if (file && (file.id !== photo.id || !on)) setFile(null);
  const own = file?.id === photo.id ? file.bitmap : null;
  // The worker's first picture is on its way: the photo stands there still.
  return byFile ? own : (shown ?? own);
}

/** The pieces of the tool in hand that are strokes to be seen. */
const strokesIn = (pieces: readonly unknown[]): StrokeOnScreen[] =>
  pieces.flatMap((piece) =>
    piece && typeof piece === 'object' && 'shown' in piece
      ? [piece.shown as StrokeOnScreen]
      : [],
  );

/**
 * What a hand paints on the photo, over it: the stroke under the hand, those
 * that wait, and those the photo isn't drawn with yet (`strokes.ts`).
 */
export function StrokesOver({
  photo,
  image,
  size,
  away,
  painting,
  plain = false,
}: {
  photo: Photo;
  /** What the stage shows under it. */
  image: StageImage;
  /** The photo's size as shown, in its own pixels. */
  size: Size;
  /** Another picture stands on the stage. */
  away: boolean;
  /** A tool that paints so is in hand. */
  painting: boolean;
  /** Something else is seen of the photo: only where strokes go shows. */
  plain?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<OnScreen | null>(null);
  const painted = useStrokes((s) => s[photo.id]);
  const pieces = usePieces(photo.id);
  const laid = painted?.laid ?? [];
  const waits = [...(painted?.coming ?? []), ...strokesIn(pieces)];
  const live = painted?.live ?? null;
  const some = laid.length + waits.length > 0 || !!live;
  const base = useBase(photo, image, painting || some);
  const view = useStageView((s) => s.views[photo.id]);
  const ratio = useScreenRatio();
  const cover = useCover((s) => s.color);
  const { width, height } = size;

  /** Where the photo is now. */
  const placed = () => {
    const box = canvas.current?.parentElement;
    const stage = box?.closest('[data-stage]');
    if (!box || !stage) return null;
    const { left, top } = stage.getBoundingClientRect();
    return placedView(
      {
        picture: box.getBoundingClientRect(),
        stage: {
          left,
          top,
          width: stage.clientWidth,
          height: stage.clientHeight,
        },
        ratio,
      },
      { width, height },
    );
  };
  useLayoutEffect(() =>
    placeStrokes(photo.id, () => (away ? null : (placed()?.edge ?? null))),
  );
  useLayoutEffect(() =>
    showStrokes(photo.id, (part) => {
      const on = away || !base ? null : placed()?.edge;
      if (!on || !base) return null;
      const across = width * on.scaleX;
      const down = height * on.scaleY;
      const laidOn = canvas.current;
      return picturePart(
        [
          { picture: base },
          ...(some && laidOn?.width
            ? [
                {
                  picture: laidOn,
                  box: {
                    x: -on.left / across,
                    y: -on.top / down,
                    width: on.width / across,
                    height: on.height / down,
                  },
                },
              ]
            : []),
        ],
        part,
        across < base.width ? { width: across, height: down } : base,
      );
    }),
  );
  const draw = useRef(() => {});
  // biome-ignore lint/correctness/useExhaustiveDependencies: where the photo is, too
  useLayoutEffect(() => {
    draw.current = () => {
      const element = canvas.current;
      const box = element?.parentElement;
      if (!element || !box) return;
      if (!some || away) {
        screen.current?.clear();
        return;
      }
      const on = placed();
      if (!on) return;
      Object.assign(element.style, styleOf(on.place));
      const { color } = getComputedStyle(box);
      const tint = (share: number) =>
        `color-mix(in srgb, ${color} ${share}%, transparent)`;
      screen.current ??= new OnScreen(element);
      try {
        screen.current.draw({
          view: on.edge,
          size: { width, height },
          base: plain ? null : base,
          laid: plain ? laid.filter((each) => !('boxes' in each)) : laid,
          waits,
          live,
          tint: { full: tint(TINT.full), pale: tint(TINT.pale) },
        });
      } catch (error) {
        // A picture let go of since: what is laid is seen once the photo is drawn.
        if (!(error instanceof DOMException)) throw error;
        screen.current.clear();
      }
    };
    draw.current();
  }, [
    painted,
    pieces,
    base,
    view,
    ratio,
    cover,
    width,
    height,
    away,
    some,
    plain,
  ]);
  useEffect(() => {
    const box = canvas.current?.parentElement;
    if (!some || !box) return;
    const stage = box.closest('[data-stage]');
    const sizes = new ResizeObserver(() => draw.current());
    sizes.observe(box);
    if (stage) sizes.observe(stage);
    return () => sizes.disconnect();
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
        data-strokes-over={laid.length + waits.length || undefined}
        data-stroke-live={live?.look.kind}
        className="absolute"
      />
    </div>
  );
}
