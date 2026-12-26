import { EdgeFinder, useScreenRatio, useStageView } from '@photo/editor';
import { Magnet, type Size } from '@photo/engine';
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { pictureUnder } from '../../../shared/lib/drag-on-stage';
import { useAreaTools } from '../model/options';
import type { XY } from './box';
import { linePath } from './live-line';
import type { useLiveLine } from './use-live-line';

/** The part of the photo on the stage, in its pixels, and how large one of them shows. */
function seenOf(part: Element, frame: Size) {
  const picture = pictureUnder(part).getBoundingClientRect();
  const stage = (part.closest('[data-stage]') ?? part).getBoundingClientRect();
  if (!picture.width || !picture.height) return null;
  const scale = picture.width / frame.width;
  const left = Math.max(picture.left, stage.left);
  const top = Math.max(picture.top, stage.top);
  const right = Math.min(picture.right, stage.right);
  const bottom = Math.min(picture.bottom, stage.bottom);
  if (right <= left || bottom <= top) return null;
  return {
    scale,
    seen: {
      x: (left - picture.left) / scale,
      y: (top - picture.top) / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
    },
  };
}

/**
 * The magnetic lasso's hand on the stage, for a tool that is one (`on`):
 * shows the way to the pointer on the live line, and tells each stretch as
 * it is settled. `last`: where the outline ends now.
 */
export function useMagnet({
  on,
  photoId,
  frame,
  last,
  live: { within, line },
  settled,
}: {
  on: boolean;
  photoId: string;
  frame: Size;
  last: XY | undefined;
  live: ReturnType<typeof useLiveLine>;
  settled: (points: XY[]) => void;
}) {
  const magnet = useRef<Magnet | null>(null);
  const width = useAreaTools((s) => s.width);
  const contrast = useAreaTools((s) => s.contrast);
  const view = useStageView((s) => s.views[photoId]);
  // The photo's edges are read as finely as the screen shows them.
  const ratio = useScreenRatio();

  const tell = useEffectEvent(settled);
  const look = useEffectEvent(() => {
    const at = within.current && seenOf(within.current, frame);
    const { width, contrast } = useAreaTools.getState();
    return at && { ...at, width, contrast };
  });
  useLayoutEffect(() => {
    if (!on) return;
    const finder = new EdgeFinder(photoId, () => look());
    const made = new Magnet(finder.find, {
      shown: (way) => {
        if (way) line.current?.set(linePath(way));
        else line.current?.clear();
      },
      settled: (points) => tell(points),
    });
    magnet.current = made;
    return () => {
      made.rest();
      finder.close();
      magnet.current = null;
    };
  }, [on, photoId, line]);

  // Points taken back or given back: it goes on from what is there.
  const [x, y] = [last?.x, last?.y];
  useLayoutEffect(() => {
    magnet.current?.startAt(
      x === undefined || y === undefined ? null : { x, y },
    );
  }, [x, y]);

  // Looked for another way, or in another part: where the hand is, anew.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as any of them changes
  useEffect(
    () => magnet.current?.again(),
    [width, contrast, view, ratio, frame],
  );

  return magnet;
}
