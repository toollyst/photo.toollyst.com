'use client';

import { msg, setBrush, usePhotoStore, useT } from '@photo/editor';

import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { usePaint } from '../../../shared/model/paint';
import { BrushSize } from '../../../shared/ui/brush-size';
import { Swatch } from '../../../shared/ui/glass';

/** Always there besides the photo's own colors. */
const BASICS = [
  { color: '#ffffff', name: msg('White') },
  { color: '#000000', name: msg('Black') },
];

/** The brush's options: its color (white, black, the photo's, any) and size. */
export function BrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const colors = usePhotoPalette(photo, 4);
  const color = usePaint((s) => s.color);
  const pick = (next: string) => {
    usePaint.setState({ color: next });
    setBrush('brush', { erase: false });
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-y-1.5">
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
        <span className="relative ml-2 size-8 shrink-0 overflow-hidden rounded-xl border">
          <input
            type="color"
            aria-label={t('Brush color')}
            title={t('Brush color')}
            value={color}
            onChange={(event) => pick(event.target.value)}
            className="absolute -inset-2 size-12 cursor-pointer border-0 bg-transparent p-0"
          />
        </span>
      </div>
      <BrushSize tool="brush" id={`${photoId}-brush`} />
    </div>
  );
}
