'use client';

import {
  ColorButton,
  type ColorPlaceOf,
  msg,
  usePhotoStore,
  useT,
} from '@photo/editor';

import { usePhotoPalette } from '../../lib/use/use-photo-palette';
import { usePaint } from '../../model/tools/paint';
import { Swatch } from '../glass';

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
  place,
  onPick,
}: {
  photoId: string;
  /** What the box for any other color is called, said. */
  label: string;
  color: string;
  /** How many of the photo's own there are. */
  count?: number;
  /** Which color of which layer it is. */
  place?: ColorPlaceOf;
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
      <ColorButton
        label={label}
        value={color}
        place={place}
        onChange={onPick}
        className="ml-2"
      />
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
