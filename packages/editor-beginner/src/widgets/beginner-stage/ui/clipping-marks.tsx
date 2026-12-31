'use client';

import { holdsPhotos } from '@photo/doc';
import { cn, type Photo, useHeldTool, useProposalStore } from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { isEmpty } from '../../../shared/lib/histogram';
import { toolWithOptions } from '../../../shared/model/column';
import { markedView, useClipping } from '../../../shared/model/stage/clipping';
import {
  useColorView,
  useReachView,
} from '../../../shared/model/stage/color-view';
import {
  countedStep,
  useBlankBottom,
} from '../../../shared/model/stage/counted-picture';
import {
  type MarkView,
  watchMarks,
} from '../../../shared/model/stage/counting';
import {
  useEdgesShown,
  useEdgesView,
} from '../../../shared/model/stage/edges-view';
import { useTarget } from '../../../shared/model/stage/looking';

/**
 * What is marked over the photo: highlights lost in red and shadows in
 * blue, as long as the column is about the photo; where a color reaches, all
 * else gray; or, in the photo's place, the edges a sharpening keeps to, or
 * what is lost alone while ⌥ is held in a drag. The last goes first, then
 * the edges, then the color's reach. A layer of its
 * own over the photo, which stays under it, so nothing ever blinks; the
 * photo and its files know nothing of it.
 */
export function ClippingMarks(props: MarksProps) {
  const clipping = useClipping((s) => s.shadows || s.highlights || !!s.alone);
  const reaching = useColorView((s) => s.reach?.photoId === props.photo.id);
  const edges = useEdgesShown((s) => s.of?.photoId === props.photo.id);
  return clipping || reaching || edges ? <Marks {...props} /> : null;
}

type MarksProps = {
  photo: Photo;
  /** Another picture than the photo's stands on the stage. */
  away: boolean;
};

/** How a view is shown: one kind isn't taken for another while the next is drawn. */
const kindOf = (view: MarkView) =>
  typeof view === 'string'
    ? view
    : 'reach' in view
      ? 'reach'
      : 'edges' in view
        ? 'edges'
        : 'marks';

function Marks({ photo, away }: MarksProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { target } = useTarget(photo);
  const tool = toolWithOptions(useHeldTool(photo.id));
  const proposed = useProposalStore((s) => photo.id in s.proposals);
  const marked = useClipping((s) => markedView(s));
  const alone = useClipping((s) =>
    s.alone?.photoId === photo.id ? s.alone : null,
  );
  const lost = alone && alone.view !== 'edges' ? alone.view : null;
  const reached = useReachView(photo);
  const reach = proposed || tool ? null : reached;
  const edged = useEdgesView(photo);
  const edges = proposed || tool ? null : edged;
  const view: MarkView | null = away
    ? null
    : (lost ??
      edges?.view ??
      reach?.view ??
      (target.kind === 'photo' && !tool && !proposed ? marked : null));
  const kind = view && kindOf(view);

  const blank = useBlankBottom(photo.id, holdsPhotos(photo), !!view);
  const step =
    kind === 'edges' && edges
      ? edges.step
      : kind === 'reach' && reach
        ? reach.step
        : alone?.after
          ? alone.after(photo)
          : countedStep(photo, blank);
  /** What the canvas has now: whose, and how it is shown. */
  const [drawn, setDrawn] = useState<{
    photoId: string;
    kind: string;
    box?: Rect;
  } | null>(null);

  const watched = useRef<ReturnType<typeof watchMarks> | null>(null);
  const latest = useRef(view);
  // Another view of the same kind (a range dragged) is looked for from
  // where it is, without a stop.
  const name = JSON.stringify(view);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `name` is the view's
  useLayoutEffect(() => {
    latest.current = view;
    if (view) watched.current?.look(view);
  }, [name]);
  useEffect(() => {
    const { current: view } = latest;
    if (!kind || !view || !step) return;
    const photoId = photo.id;
    // On a canvas with no photo, black and white alone are nothing lost.
    const levels = !!blank && kind !== 'reach' && kind !== 'edges';
    const watch = watchMarks(
      photoId,
      step,
      { view, levels },
      (marks, of, { levels: counted, box }) => {
        const nothing = counted && isEmpty(counted, true);
        canvas.current
          ?.getContext('bitmaprenderer')
          ?.transferFromImageBitmap(nothing ? null : marks);
        if (nothing) marks.close();
        setDrawn({ photoId, kind: kindOf(of), box });
      },
    );
    watched.current = watch;
    return () => {
      watch.stop();
      watched.current = null;
    };
  }, [photo.id, step, kind, blank]);

  // What stands alone goes the moment it isn't asked for; marks stay until
  // the next are there.
  const shown = !!kind && drawn?.photoId === photo.id && drawn.kind === kind;
  return (
    <canvas
      ref={canvas}
      data-clipping-marks={shown ? kind : undefined}
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        !shown && 'invisible',
      )}
      // Only the part on the stage is there: where it lies on the photo.
      style={
        drawn?.box && {
          left: `${drawn.box.x * 100}%`,
          top: `${drawn.box.y * 100}%`,
          width: `${drawn.box.width * 100}%`,
          height: `${drawn.box.height * 100}%`,
        }
      }
    />
  );
}
