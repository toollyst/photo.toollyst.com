'use client';

import {
  applyLook,
  cn,
  isLook,
  msg,
  type Photo,
  quickGroupOf,
  removeLook,
  usePhotoStore,
  useRecipeThumb,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import type { PresetDefinition } from '@photo/engine';
import { LOOK_CATEGORIES, presets } from '@photo/engine-tools';
import { Skeleton } from '@photo/ui/components/skeleton';
import { Slider } from '@photo/ui/components/slider';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';

import { useBeginner } from '../../../shared/model/beginner';
import { FloatingSheet } from '../../../shared/ui/floating-sheet';

/** Every look: a recipe that only changes color and light. */
const LOOKS = presets.filter((preset) => isLook(preset.steps));

const TABS = [{ id: 'all', label: msg('All') }, ...LOOK_CATEGORIES] as const;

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
  const name = look ? t(look.name) : t('Original');
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className="group/look flex flex-col gap-1.5 rounded-xl p-1 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground"
    >
      <span
        className={cn(
          'relative aspect-[4/5] w-full overflow-hidden rounded-[10px] bg-checkerboard',
          selected && 'shadow-[0_0_0_2px_var(--card),0_0_0_3.5px_var(--brand)]',
        )}
      >
        {url ? (
          <Image src={url} alt="" fill unoptimized className="object-cover" />
        ) : (
          <Skeleton className="absolute inset-0 rounded-none" />
        )}
      </span>
      <span className="px-0.5 whitespace-nowrap">{name}</span>
    </button>
  );
}

/**
 * Looks: each one shown on the photo itself, by kind (portraits, film,
 * food). Picking one puts it right on the photo, under the layers, in place
 * of the one before (one undo); Strength softens it.
 */
export function LooksSheet({ photo }: { photo: Photo }) {
  const t = useT();
  const open = useBeginner((s) => s.sheet === 'looks');
  const current = quickGroupOf(photo);
  const strength = current?.strength ?? 100;

  return (
    <FloatingSheet
      title={t('Looks')}
      open={open}
      onClose={() => useBeginner.getState().setSheet(null)}
      className="top-1/2 w-[760px] -translate-y-1/2"
    >
      <Tabs defaultValue="all">
        <TabsList>
          {TABS.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {t(tab.label)}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map((tab) => {
          const looks =
            tab.id === 'all'
              ? LOOKS
              : LOOKS.filter((look) => look.categories?.includes(tab.id));
          return (
            <TabsContent key={tab.id} value={tab.id}>
              <div className="grid max-h-[46vh] grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
                <LookTile
                  photo={photo}
                  look={null}
                  selected={!current}
                  onPick={() => removeLook(photo.id)}
                />
                {looks.map((look) => (
                  <LookTile
                    key={look.id}
                    photo={photo}
                    look={look}
                    selected={current?.presetId === look.id}
                    onPick={() => applyLook(photo.id, look)}
                  />
                ))}
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
      {/* Always there, unusable without a look: nothing moves. */}
      <div
        className={cn(
          'flex items-center gap-4',
          !current && 'pointer-events-none opacity-0',
        )}
        aria-hidden={!current}
      >
        <label
          htmlFor={`${photo.id}-look-strength`}
          className="text-[13px] whitespace-nowrap"
        >
          {t('Strength')}
        </label>
        <Slider
          id={`${photo.id}-look-strength`}
          aria-label={t('Strength')}
          min={0}
          max={100}
          value={[strength]}
          disabled={!current}
          onValueChange={(next) => {
            if (!current) return;
            usePhotoStore
              .getState()
              .setGroupStrength(
                photo.id,
                current.id,
                Array.isArray(next) ? next[0] : Number(next),
              );
          }}
        />
        <span className="min-w-[4ch] text-right font-mono text-xs text-muted-foreground">
          {strength}
        </span>
      </div>
    </FloatingSheet>
  );
}
