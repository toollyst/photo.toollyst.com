'use client';

import { fieldSpec, type Size } from '@photo/engine';
import { getTool } from '@photo/tools';
import {
  LoaderCircleIcon,
  SlidersHorizontalIcon,
  SplitSquareHorizontalIcon,
  TypeIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { outputOf, type Photo, usePhotoStore } from '@/src/entities/photo';
import { CanvasPicker, placedItems } from '@/src/features/canvas-handles';
import { ImageStage } from '@/src/features/compare-view';
import { isLook, quickGroupOf, quickStepsOf } from '@/src/features/presets';
import { matchesQuery } from '@/src/shared/lib/use-media-query';
import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';
import { ADJUST_PANEL_ID } from '../lib/ids';

/**
 * Texts on the finished photo whose words the recipe pins, each with the
 * box in the Adjust panel that changes it.
 */
function pinnedTexts(photo: Photo, frame: Size) {
  const group = quickGroupOf(photo);
  if (!group) return [];
  const aspect = (id: string) => {
    const { photos, results } = usePhotoStore.getState();
    const other = photos[id];
    if (!other) return 0;
    const size = outputOf(other, results[id]);
    return size.height ? size.width / size.height : 0;
  };
  return placedItems(photo, photo.steps.length - 1, frame, aspect).flatMap(
    (item) => {
      const step = photo.steps.find((s) => s.id === item.stepId);
      const tool = step && getTool(step.toolId);
      if (!step?.knobs || step.groupId !== group.id || !tool) return [];
      const key = Object.keys(step.knobs).find(
        (k) => k in tool.fields && fieldSpec(tool, k).type === 'text',
      );
      if (!key) return [];
      return [
        {
          ...item,
          name: step.knobs[key].label ?? fieldSpec(tool, key).label,
          inputId: `knob-${step.id}-${key}`,
        },
      ];
    },
  );
}

/** Quick view's picture: the active photo as it will save; the original while Compare is held. */
export function QuickStage({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const computing = usePhotoStore((s) => s.computing[photoId] ?? false);
  const status = usePhotoStore((s) => s.status[photoId]);
  const [holding, setHolding] = useState(false);
  // Let go anywhere, even off the button, and the edit comes back.
  useEffect(() => {
    if (!holding) return;
    const release = () => setHolding(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, [holding]);
  if (!photo) return null;
  const output = outputOf(photo, results);
  const recipe = quickGroupOf(photo)?.name;
  const changed = photo.steps.length > 0;
  const before = holding && changed;
  const shown = before ? photo.source : output;
  const texts =
    before || results?.tiles?.length ? [] : pinnedTexts(photo, output);
  const quickSteps = quickStepsOf(photo);
  // Phones show the settings under the recipes; this chip takes you there.
  const adjustable =
    isLook(quickSteps) ||
    quickSteps.some((step) => Object.keys(step.knobs ?? {}).length);
  const hold = (event: React.KeyboardEvent) =>
    (event.key === ' ' || event.key === 'Enter') && !event.repeat;

  return (
    <section
      aria-label="Photo"
      className={cn('relative flex min-h-0 flex-1 flex-col', className)}
    >
      <ImageStage
        image={{
          width: shown.width,
          height: shown.height,
          url: shown.url,
          thumbUrl: shown.thumbUrl,
        }}
        comparing={false}
        overlay={
          texts.length ? (
            <CanvasPicker
              items={texts}
              image={output}
              onPick={(stepId) => {
                const input = document.getElementById(
                  texts.find((item) => item.stepId === stepId)?.inputId ?? '',
                );
                if (
                  !(
                    input instanceof HTMLInputElement ||
                    input instanceof HTMLTextAreaElement
                  )
                )
                  return;
                input.focus();
                input.select();
              }}
            />
          ) : null
        }
        labels={{ before: 'Original', after: recipe ?? 'Edited' }}
        alt={`${photo.name}, ${
          before ? 'before' : (recipe ?? (changed ? 'edited' : 'original'))
        }`}
      >
        {before ? (
          <span className="pointer-events-none absolute top-3 left-3 z-20 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white">
            Before
          </span>
        ) : null}
        {adjustable ? (
          <button
            type="button"
            onClick={() =>
              document.getElementById(ADJUST_PANEL_ID)?.scrollIntoView({
                behavior: matchesQuery('(prefers-reduced-motion: reduce)')
                  ? 'auto'
                  : 'smooth',
                block: 'start',
              })
            }
            className="absolute right-3 bottom-3 z-20 inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-semibold whitespace-nowrap text-brand shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40 lg:hidden"
          >
            <SlidersHorizontalIcon className="size-3.5" />
            Adjust
          </button>
        ) : null}
        {texts.length ? (
          <p className="pointer-events-none absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border bg-background/90 px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-sm">
            <TypeIcon className="size-3.5" />
            <span className="max-lg:hidden">Click</span>
            <span className="lg:hidden">Tap</span> the text to change it
          </p>
        ) : null}
        <span className="absolute top-3 right-3 z-20 flex items-center gap-2">
          {computing ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-2xl border bg-background px-3 py-1 text-xs font-medium whitespace-nowrap text-brand shadow-sm"
            >
              <LoaderCircleIcon className="size-3.5 animate-spin" />
              {status ?? 'Updating'}
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            aria-pressed={before}
            disabled={!changed}
            title="Hold to see the photo before the recipe"
            onPointerDown={(event) => {
              event.preventDefault();
              setHolding(true);
            }}
            onKeyDown={(event) => {
              if (!hold(event)) return;
              event.preventDefault();
              setHolding(true);
            }}
            onKeyUp={(event) => {
              if (event.key === ' ' || event.key === 'Enter') setHolding(false);
            }}
            onBlur={() => setHolding(false)}
            onContextMenu={(event) => event.preventDefault()}
            className={cn(
              'touch-none rounded-full bg-background shadow-sm whitespace-nowrap select-none',
              before && 'bg-brand/10 text-brand',
            )}
          >
            <SplitSquareHorizontalIcon />
            Hold to compare
          </Button>
        </span>
      </ImageStage>
    </section>
  );
}
