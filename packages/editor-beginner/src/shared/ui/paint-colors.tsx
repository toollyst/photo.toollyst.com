'use client';

import { msg, usePhotoStore, useT } from '@photo/editor';

import { usePhotoPalette } from '../lib/use-photo-palette';
import { usePaint } from '../model/paint';
import { Swatch } from './glass';

/** Always there besides the photo's own colors. */
const BASICS = [
  { color: '#ffffff', name: msg('White') },
  { color: '#000000', name: msg('Black') },
];

/** The color what is drawn by hand is drawn in: white, black, the photo's own colors, or any. */
export function PaintColors({
  photoId,
  label,
  onPick,
}: {
  photoId: string;
  /** What the box for any other color is called, said. */
  label: string;
  onPick?: () => void;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const colors = usePhotoPalette(photo, 4);
  const color = usePaint((s) => s.color);
  const pick = (next: string) => {
    usePaint.setState({ color: next });
    onPick?.();
  };
  return (
    <>
      {BASICS.map((each) => (
        <Swatch
          key={each.color}
          paint={each.color}
          label={t(each.name, undefined, 'color')}
          selected={color === each.color}
          onClick={() => pick(each.color)}
        />
      ))}
      {colors.map((each) => (
        <Swatch
          key={each}
          paint={each}
          label={t('Color {color}', { color: each })}
          selected={color === each}
          onClick={() => pick(each)}
        />
      ))}
      <span className="relative ml-2 size-8 shrink-0 overflow-hidden rounded-xl border pointer-coarse:size-11">
        <input
          type="color"
          aria-label={label}
          title={label}
          value={color}
          onChange={(event) => pick(event.target.value)}
          className="absolute -inset-2 size-16 cursor-pointer border-0 bg-transparent p-0"
        />
      </span>
    </>
  );
}
