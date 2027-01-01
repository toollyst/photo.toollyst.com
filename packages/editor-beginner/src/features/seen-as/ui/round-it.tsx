'use client';

import { artboardsOf } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '@photo/editor';

import { useSoonPicture } from '../../../shared/lib/use/use-soon-picture';
import { useOver, useSeenAs } from '../../../shared/model/stage/seen-as';
import { Drawn } from '../../../shared/ui/stage/drawn';

/** A photo as it is now, drawn again as it changes. */
function usePictureOf(photo: Photo | undefined): ImageBitmap | null {
  const drawn = useSoonPicture(
    photo?.id ?? null,
    [photo?.steps, photo?.groups],
    async (wanted) => {
      if (!photo) return null;
      const picture = await pictureWithSoon(
        photo.id,
        ({ steps, groups }) => ({ steps, groups }),
        wanted,
        { keptOnly: true },
      );
      return picture && { picture };
    },
  );
  return drawn?.picture ?? null;
}

const SIDES = [-1, 0, 1].flatMap((down) =>
  [-1, 0, 1].flatMap((across) => (down || across ? [{ across, down }] : [])),
);

/** The photo once more on each side of it, and where it is itself. */
export function TiledRound({ photo }: { photo: Photo }) {
  const on = useSeenAs((s) => s.tiled);
  const picture = usePictureOf(on ? photo : undefined);
  if (!on) return null;
  return (
    <div
      aria-hidden="true"
      data-tiled-round
      data-seen-by
      className="pointer-events-none absolute inset-0"
    >
      {picture
        ? SIDES.map(({ across, down }) => (
            <span
              key={`${across} ${down}`}
              className="absolute size-full"
              style={{ left: `${across * 100}%`, top: `${down * 100}%` }}
            >
              <Drawn picture={picture} />
            </span>
          ))
        : null}
      <span className="absolute inset-0 outline-1 outline-brand/60 outline-dashed" />
    </div>
  );
}

/** Another open photo laid over this one, as large as it fits. */
export function PhotoOver({ photoId }: { photoId: string }) {
  const over = useOver(photoId);
  const other = usePhotoStore((s) =>
    over ? s.photos[over.photoId] : undefined,
  );
  const picture = usePictureOf(other);
  if (!over || !picture) return null;
  return (
    <div
      aria-hidden="true"
      data-photo-over
      data-seen-by
      className="pointer-events-none absolute inset-0"
      style={{ opacity: over.opacity / 100 }}
    >
      <Drawn picture={picture} className="object-contain" />
    </div>
  );
}

/** SMPTE ST 2046-1: what happens in 93 % of the picture, what is read in 90 %. */
const SAFE = [0.93, 0.9];

/** The middle of each page, and how far in a television may cut. */
export function PageMarks({ photo }: { photo: Photo }) {
  const on = useSeenAs((s) => s.marks);
  if (!on) return null;
  const { width, height } = layerFrame(photo);
  const pages = artboardsOf(photo)?.boards ?? [{ x: 0, y: 0, width, height }];
  const d = pages
    .flatMap((page) => {
      const [cx, cy] = [page.x + page.width / 2, page.y + page.height / 2];
      const arm = Math.min(page.width, page.height) / 24;
      return [
        `M${cx - arm} ${cy}h${2 * arm}M${cx} ${cy - arm}v${2 * arm}`,
        ...SAFE.map((share) => {
          const [w, h] = [page.width * share, page.height * share];
          return `M${cx - w / 2} ${cy - h / 2}h${w}v${h}h${-w}z`;
        }),
      ];
    })
    .join('');
  return (
    <svg
      aria-hidden="true"
      data-page-marks
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full overflow-visible fill-none"
    >
      {/* Seen on a light picture and a dark one. */}
      <path
        d={d}
        vectorEffect="non-scaling-stroke"
        className="stroke-black/60 stroke-3"
      />
      <path d={d} vectorEffect="non-scaling-stroke" className="stroke-white" />
    </svg>
  );
}
