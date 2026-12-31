'use client';

import { patternSurround } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  type StageGround,
  usePhotoStore,
  useStageView,
} from '@photo/editor';
import { previewScaleOf, type Rect } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import {
  laidAs,
  outlineBounds,
  patternBounds,
  useEditedPattern,
} from '../../../shared/model/tools/pattern-edit';
import { Drawn } from '../ui/ground';

type Repeated = { swatch: string; picture: ImageBitmap; bounds: Rect };

/**
 * What the stage shows while a pattern is changed: it, repeated over all of
 * the photo, its own layer where it lies. Drawn again as it changes, one at
 * a time, the last there until then. Null: the photo as it is.
 */
export function usePatternGround(photo: Photo): StageGround | null {
  const { id: photoId, steps, groups, source } = photo;
  const editing = useEditedPattern(photoId);
  const swatch = editing?.swatch ?? null;
  const from = editing?.from ?? null;
  /** Looked at closer than the screen's copy is: its own pixels. */
  const full = useStageView(
    (s) => (s.zooms[photoId] ?? 0) > previewScaleOf(source),
  );
  const [drawn, setDrawn] = useState<Repeated | null>(null);
  const work = useRef<{ busy: boolean; next: (() => Promise<void>) | null }>({
    busy: false,
    next: null,
  });

  /** What is asked for: a picture of anything else is dropped. */
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    wanted.current = swatch;
    return () => {
      wanted.current = null;
    };
  }, [swatch]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another state of the photo's layers is another picture
  useEffect(() => {
    if (!swatch) return;
    const queue = work.current;
    queue.next = async () => {
      const now = usePhotoStore.getState().photos[photoId];
      let bounds = now ? await patternBounds(now, swatch) : null;
      if (!bounds) return;
      const picture = await pictureWithSoon(
        photoId,
        (at) => {
          bounds = outlineBounds(at, swatch) ?? bounds;
          return (
            bounds &&
            patternSurround(at, swatch, {
              bounds,
              frame: layerFrame(at),
              laid: laidAs(at, swatch, from),
              scale: full ? 1 : previewScaleOf(at.source),
            })
          );
        },
        () => wanted.current === swatch,
        { keptOnly: true, full, apart: true },
      );
      const at = bounds;
      if (!picture) return;
      setDrawn((before) => {
        before?.picture.close();
        return { swatch, picture, bounds: at };
      });
    };
    const run = async () => {
      if (queue.busy) return;
      queue.busy = true;
      try {
        while (queue.next) {
          const next = queue.next;
          queue.next = null;
          await next().catch((error: unknown) => console.warn(error));
        }
      } finally {
        queue.busy = false;
      }
    };
    void run();
  }, [photoId, swatch, from, steps, groups, full]);

  // Done: nothing of it is kept.
  useEffect(() => {
    if (swatch) return;
    setDrawn((before) => {
      before?.picture.close();
      return null;
    });
  }, [swatch]);

  if (!swatch || drawn?.swatch !== swatch) return null;
  const { bounds } = drawn;
  const size = layerFrame(photo);
  return {
    size,
    picture: (
      <div data-pattern-ground className="absolute inset-0 shadow-lg">
        <Drawn picture={drawn.picture} />
        {/* Its own copy, among the others. */}
        <span
          aria-hidden="true"
          data-pattern-own
          className="pointer-events-none absolute outline-1 outline-brand/60 outline-dashed"
          style={{
            left: `${(100 * bounds.x) / size.width}%`,
            top: `${(100 * bounds.y) / size.height}%`,
            width: `${(100 * bounds.width) / size.width}%`,
            height: `${(100 * bounds.height) / size.height}%`,
          }}
        />
      </div>
    ),
    at: null,
  };
}
