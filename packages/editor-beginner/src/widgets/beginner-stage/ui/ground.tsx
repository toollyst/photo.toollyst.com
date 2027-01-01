'use client';

import type { PhotoDocument } from '@photo/doc';
import { cn, type Photo, pictureOnPhoto } from '@photo/editor';
import { invertHomography, type Size, squareToQuad } from '@photo/engine';
import { useRef } from 'react';

import { useBox } from '../../../shared/lib/use/use-box';
import type { Kept } from '../../../shared/model/framing';
import { Drawn, DrawnToScreen } from '../../../shared/ui/stage/drawn';

/** The whole photo under its frame: dark where nothing is drawn of it yet. */
export const WholePicture = ({ picture }: { picture: ImageBitmap | null }) => (
  <div
    data-whole={picture ? 'drawn' : 'coming'}
    className="absolute inset-0 bg-black/75 shadow-lg"
  >
    {picture ? <DrawnToScreen picture={picture} /> : null}
  </div>
);

/**
 * Pictures of a photo where they lie on it as `on` has it (cropped, turned
 * or leaning another way than when they were drawn), the last on top, dark
 * where there is none.
 */
export function KeptPictures({
  photo,
  on,
  kept,
}: {
  photo: Photo;
  on: Pick<PhotoDocument, 'steps' | 'groups'>;
  kept: readonly Kept[];
}) {
  const whole = kept.length > 1;
  return (
    <div
      data-whole={whole ? 'drawn' : 'coming'}
      className={cn(
        'absolute inset-0 overflow-hidden shadow-lg',
        !whole && 'bg-black/75',
      )}
    >
      {kept.map(({ picture, of }, index) => {
        const place = pictureOnPhoto(photo, of, on);
        if (!place) return null;
        const {
          map: [a, b, c, d, e, f],
          from,
          to,
        } = place;
        return (
          <Drawn
            // biome-ignore lint/suspicious/noArrayIndexKey: what is drawn in one stays as the other comes
            key={index}
            picture={picture}
            className="origin-top-left"
            style={{
              width: `${(from.width / to.width) * 100}%`,
              height: `${(from.height / to.height) * 100}%`,
              transform: `translate(${(e / from.width) * 100}%, ${(f / from.height) * 100}%) matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`,
            }}
          />
        );
      })}
    </div>
  );
}

/** The CSS transform that puts `quad` (0–1 of a box) in the corners of a box of this size. */
export function matrixTo(quad: readonly number[], { width, height }: Size) {
  const from = squareToQuad(quad);
  const m = from && invertHomography(from);
  if (!m || !width || !height) return undefined;
  const [a, b, c, d, e, f, g, h, i] = m;
  // From the box's pixels to 0–1, and back; column by column.
  const across = [a, (d * height) / width, 0, g / width];
  const down = [(b * width) / height, e, 0, h / height];
  const at = [c * width, f * height, 0, i];
  return `matrix3d(${[...across, ...down, 0, 0, 1, 0, ...at].join(',')})`;
}

/** What was framed of a picture, as the photo is about to show it. */
export function FramedPicture({
  picture,
  quad,
}: {
  picture: ImageBitmap;
  quad: readonly number[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = useBox(box);
  return (
    <div
      ref={box}
      data-framed=""
      className="absolute inset-0 overflow-hidden shadow-lg"
    >
      <Drawn
        picture={picture}
        className="origin-top-left"
        style={{ transform: size ? matrixTo(quad, size) : undefined }}
      />
    </div>
  );
}
