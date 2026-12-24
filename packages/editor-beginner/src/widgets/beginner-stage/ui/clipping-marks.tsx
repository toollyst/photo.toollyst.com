'use client';

import { cn, type Photo, useHeldTool, useProposalStore } from '@photo/editor';
import type { ClipView } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { isEmpty } from '../../../shared/lib/histogram';
import { holdsPhotos } from '../../../shared/lib/other-photos';
import { markedView, useClipping } from '../../../shared/model/clipping';
import { toolWithOptions } from '../../../shared/model/column';
import {
  countedStep,
  useBlankBottom,
} from '../../../shared/model/counted-picture';
import { watchMarks } from '../../../shared/model/counting';
import { useTarget } from '../../../shared/model/looking';

/**
 * Where the photo is lost, over it: highlights red and shadows blue while
 * they are marked, as long as the column is about the photo; or, while ⌥
 * is held in a drag, what is lost alone in the photo's place. A layer of
 * its own over the photo, which stays under it, so nothing ever blinks;
 * the photo and its files know nothing of it.
 */
export function ClippingMarks(props: MarksProps) {
  const any = useClipping((s) => s.shadows || s.highlights || !!s.alone);
  return any ? <Marks {...props} /> : null;
}

type MarksProps = {
  photo: Photo;
  /** Another picture than the photo's stands on the stage. */
  away: boolean;
};

function Marks({ photo, away }: MarksProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { target } = useTarget(photo);
  const tool = toolWithOptions(useHeldTool(photo.id));
  const proposed = useProposalStore((s) => photo.id in s.proposals);
  const marked = useClipping((s) => markedView(s));
  const alone = useClipping((s) =>
    s.alone?.photoId === photo.id ? s.alone : null,
  );
  const view: ClipView | null = away
    ? null
    : (alone?.view ??
      (target.kind === 'photo' && !tool && !proposed ? marked : null));

  const blank = useBlankBottom(photo.id, holdsPhotos(photo), !!view);
  const step = alone?.after ? alone.after(photo) : countedStep(photo, blank);
  /** What the canvas has now: whose, and how it is shown. */
  const [drawn, setDrawn] = useState<{
    photoId: string;
    view: ClipView;
  } | null>(null);

  useEffect(() => {
    if (!view || !step) return;
    const photoId = photo.id;
    // On a canvas with no photo, black and white alone are nothing lost.
    const levels = !!blank;
    const stop = watchMarks(
      photoId,
      step,
      { view, levels },
      (marks, counted) => {
        const nothing = counted && isEmpty(counted, true);
        canvas.current
          ?.getContext('bitmaprenderer')
          ?.transferFromImageBitmap(nothing ? null : marks);
        if (nothing) marks.close();
        setDrawn({ photoId, view });
      },
    );
    return stop;
  }, [photo.id, step, view, blank]);

  // What stands alone goes the moment it isn't asked for; marks stay until
  // the next are there.
  const shown =
    !!view &&
    drawn?.photoId === photo.id &&
    (drawn.view === view || typeof drawn.view === 'object');
  return (
    <canvas
      ref={canvas}
      data-clipping-marks={
        shown && drawn
          ? typeof drawn.view === 'object'
            ? 'marks'
            : drawn.view
          : undefined
      }
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        !shown && 'invisible',
      )}
    />
  );
}
