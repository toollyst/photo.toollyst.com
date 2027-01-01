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

import { useSoonPicture } from '../../../shared/lib/use/use-soon-picture';
import {
  laidAs,
  outlineBounds,
  patternBounds,
  useEditedPattern,
} from '../../../shared/model/tools/pattern-edit';
import { Drawn } from '../../../shared/ui/stage/drawn';

type Repeated = { picture: ImageBitmap; bounds: Rect };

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
  const drawn = useSoonPicture<Repeated>(
    swatch,
    [photoId, from, steps, groups, full],
    async (wanted) => {
      const now = usePhotoStore.getState().photos[photoId];
      let bounds = now && swatch ? await patternBounds(now, swatch) : null;
      if (!bounds || !swatch) return null;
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
        wanted,
        { keptOnly: true, full, apart: true },
      );
      return picture && { picture, bounds };
    },
  );

  if (!drawn) return null;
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
