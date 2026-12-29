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

/** White, black, the photo's own colors, or any: one of them picked. */
export function ColorPicks({
  photoId,
  label,
  color,
  count = 4,
  onPick,
}: {
  photoId: string;
  /** What the box for any other color is called, said. */
  label: string;
  color: string;
  /** How many of the photo's own there are. */
  count?: number;
  onPick: (color: string) => void;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const colors = usePhotoPalette(photo, count);
  return (
    <>
      {BASICS.map((each) => (
        <Swatch
          key={each.color}
          paint={each.color}
          label={t(each.name, undefined, 'color')}
          selected={color === each.color}
          onClick={() => onPick(each.color)}
        />
      ))}
      {colors.map((each) => (
        <Swatch
          key={each}
          paint={each}
          label={t('Color {color}', { color: each })}
          selected={color === each}
          onClick={() => onPick(each)}
        />
      ))}
      <span className="relative ml-2 size-8 shrink-0 overflow-hidden rounded-xl border pointer-coarse:size-11">
        <input
          type="color"
          aria-label={label}
          title={label}
          value={color}
          onChange={(event) => onPick(event.target.value)}
          className="absolute -inset-2 size-16 cursor-pointer border-0 bg-transparent p-0"
        />
      </span>
    </>
  );
}

/** The color what is drawn by hand is drawn in. */
export function PaintColors({
  photoId,
  label,
  onPick,
}: {
  photoId: string;
  label: string;
  onPick?: () => void;
}) {
  const color = usePaint((s) => s.color);
  return (
    <ColorPicks
      photoId={photoId}
      label={label}
      color={color}
      onPick={(next) => {
        usePaint.setState({ color: next });
        onPick?.();
      }}
    />
  );
}
