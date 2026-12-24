'use client';

import { msg, setBrush, usePhotoStore, useT } from '@photo/editor';

import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { usePaint } from '../../../shared/model/paint';
import { BrushSize, BrushSlider } from '../../../shared/ui/brush-size';
import { Swatch } from '../../../shared/ui/glass';

/** Always there besides the photo's own colors. */
const BASICS = [
  { color: '#ffffff', name: msg('White') },
  { color: '#000000', name: msg('Black') },
];

/** What the brush paints in: white, black, the photo's own colors, or any. */
function Colors({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const colors = usePhotoPalette(photo, 4);
  const color = usePaint((s) => s.color);
  const pick = (next: string) => {
    usePaint.setState({ color: next });
    setBrush('brush', { erase: false });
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
          aria-label={t('Brush color')}
          title={t('Brush color')}
          value={color}
          onChange={(event) => pick(event.target.value)}
          className="absolute -inset-2 size-16 cursor-pointer border-0 bg-transparent p-0"
        />
      </span>
    </>
  );
}

/** The brush's options: its color and its size. */
export function BrushOptions({ photoId }: { photoId: string }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-y-1.5">
        <Colors photoId={photoId} />
      </div>
      <BrushSize tool="brush" id={`${photoId}-brush`} />
    </div>
  );
}

/** The same in a phone's row: the size stays, the colors slide under a finger. */
export function BrushRow({ photoId }: { photoId: string }) {
  return (
    <>
      <BrushSlider tool="brush" sized className="w-28 shrink-0" />
      <div className="flex h-11 min-w-0 flex-1 items-center overflow-x-auto scrollbar-none">
        <Colors photoId={photoId} />
      </div>
    </>
  );
}
