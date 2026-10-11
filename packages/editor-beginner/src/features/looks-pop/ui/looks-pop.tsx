'use client';

import {
  applyLook,
  cn,
  isLook,
  type Photo,
  quickGroupOf,
  removeLook,
  usePhotoStore,
  useRecipeThumb,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import type { PresetDefinition } from '@photo/engine';
import { presets } from '@photo/engine-tools';
import { Skeleton } from '@photo/ui/components/skeleton';

import { Ruler } from '../../../shared/ui/ruler';
import { Reveal } from './reveal';

/** Every look: a recipe that only changes color and light. */
const LOOKS = presets.filter((preset) => isLook(preset.steps));

function LookTile({
  photo,
  look,
  selected,
  onPick,
}: {
  photo: Photo;
  look: PresetDefinition | null;
  selected: boolean;
  onPick: () => void;
}) {
  const t = useT();
  const thumb = useRecipeThumb(photo, look);
  const url = look ? thumb.url : photo.source.thumbUrl;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className="flex w-16 shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground"
    >
      <span
        className={cn(
          'relative size-[50px] overflow-hidden rounded-xl bg-checkerboard ring-1 ring-foreground/10 ring-inset transition-shadow motion-reduce:transition-none',
          selected &&
            'ring-0 shadow-[0_0_0_2px_var(--glass),0_0_0_3.5px_var(--foreground)]',
        )}
      >
        {url ? (
          <Image src={url} alt="" fill unoptimized className="object-cover" />
        ) : (
          <Skeleton className="absolute inset-0 rounded-none" />
        )}
      </span>
      {/*
       * Every look as wide as the next, so the photos sit evenly apart; a
       * long name takes a second line, and every name keeps room for two so
       * the photos stay in a row.
       */}
      <span className="min-h-[2lh] w-full text-center leading-tight text-balance [overflow-wrap:anywhere]">
        {look ? t(look.name) : t('Original')}
      </span>
    </button>
  );
}

/**
 * Looks, over the dock: each one on the photo itself in a row that scrolls
 * the popover's whole width, Strength on a ruler under them once a look is
 * on (it springs in). Picking one puts it right on the photo in place of the
 * one before (one undo).
 */
export function LooksPop({ photo }: { photo: Photo }) {
  const t = useT();
  const current = quickGroupOf(photo);
  const strength = current?.strength ?? 100;
  return (
    <div className="flex w-[520px] max-w-full flex-col">
      {/*
       * Edge to edge of the popover, the first and last look inset as far
       * as its padding, so a picked one's ring is never cut, scrolled or not.
       */}
      <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pt-1 pb-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        <LookTile
          photo={photo}
          look={null}
          selected={!current}
          onPick={() => removeLook(photo.id)}
        />
        {LOOKS.map((look) => (
          <LookTile
            key={look.id}
            photo={photo}
            look={look}
            selected={current?.presetId === look.id}
            onPick={() => applyLook(photo.id, look)}
          />
        ))}
      </div>
      {/* Only with a look on: without one it would change nothing. */}
      <Reveal open={!!current}>
        <div className="pt-3 pb-0.5">
          <Ruler
            name={t('Strength')}
            valueText={String(strength)}
            value={strength}
            min={0}
            max={100}
            origin={100}
            scale={3}
            ticks={[5, 25]}
            onChange={(value) => {
              if (!current) return;
              usePhotoStore
                .getState()
                .setGroupStrength(photo.id, current.id, value);
            }}
          />
        </div>
      </Reveal>
    </div>
  );
}
