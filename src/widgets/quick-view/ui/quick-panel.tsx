'use client';

import { prop } from '@photo/engine';
import {
  ArrowRightIcon,
  DownloadIcon,
  FolderArchiveIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { useState } from 'react';

import { outputOf, usePhotoStore } from '@/src/entities/photo';
import { useAppViewStore } from '@/src/features/app-view';
import {
  downloadAllPhotos,
  downloadOutput,
  downloadOutputTiles,
} from '@/src/features/download-image';
import {
  applyQuickRecipe,
  combinesPhotos,
  editQuickStep,
  isLook,
  quickGroupOf,
  quickRecipeChanged,
  quickStepsOf,
  setQuickStrength,
  usePresetStore,
} from '@/src/features/presets';
import { KnobEnds, KnobForm, PropControl } from '@/src/features/step-form';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  stripExtension,
} from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { scrollAreaClass } from '@/src/shared/ui/panel';
import { Button } from '@/src/shared/ui/shadcn/button';

import { findRecipe } from '../lib/recipes';

/** One slider for how much of a look shows, for recipes that are only a look. */
const STRENGTH = prop.number({
  label: 'Strength',
  default: 100,
  min: 0,
  max: 100,
  unit: '%',
  slider: true,
});

/** What the photos save as, and the button that saves them. */
function SaveBar({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const count = usePhotoStore((s) => s.order.length);
  const [busy, setBusy] = useState(false);
  if (!photo) return null;
  const output = outputOf(photo, results);
  const tiles = results?.tiles ?? [];
  const document = results?.document;

  const save = async () => {
    setBusy(true);
    try {
      if (count > 1) await downloadAllPhotos();
      else if (tiles.length && !document) {
        await downloadOutputTiles(photoId, stripExtension(photo.name));
      } else await downloadOutput(photoId);
    } finally {
      setBusy(false);
    }
  };

  return (
    // On phones the page scrolls; the button stays in reach at the bottom.
    <div className="grid shrink-0 grid-cols-1 gap-3 border-t bg-sidebar px-4 pt-3 pb-4 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <p className="flex flex-wrap justify-between gap-x-3 font-mono text-[11.5px] text-muted-foreground">
        <span>
          {formatDimensions(output.width, output.height)} ·{' '}
          {document ? 'PDF' : formatImageType(output.type)}
        </span>
        <span>
          {formatBytes(document?.blob.size ?? output.size)}
          {count > 1 ? ' this photo' : ''}
        </span>
      </p>
      <Button
        size="lg"
        disabled={busy}
        onClick={() => void save()}
        className="h-11 rounded-xl bg-brand text-[15px] whitespace-nowrap text-brand-foreground hover:bg-brand/90"
      >
        {count > 1 ? <FolderArchiveIcon /> : <DownloadIcon />}
        {count > 1 ? `Download ${count} photos` : 'Download'}
      </Button>
    </div>
  );
}

/** Quick view's side: the recipe on the photos and the few settings it pins. */
export function QuickPanel({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const count = usePhotoStore((s) => s.order.length);
  const userPresets = usePresetStore((s) => s.userPresets);
  if (!photo) return null;
  const group = quickGroupOf(photo);
  const steps = quickStepsOf(photo);
  const recipe = findRecipe(group?.presetId, userPresets);
  const look = !!group && isLook(steps);
  const changed = !!recipe && quickRecipeChanged(photo, recipe);
  const Icon = recipe?.icon;

  const openInPro = () => {
    useAppViewStore.getState().setView('pro');
    if (group) {
      usePhotoStore
        .getState()
        .select(photo.id, { kind: 'group', groupId: group.id });
    }
  };

  return (
    <aside
      aria-label="Adjust"
      className={cn('flex min-h-0 flex-col bg-sidebar', className)}
    >
      <div
        className={cn(
          'grid min-h-0 flex-1 grid-cols-1 content-start gap-5 px-4 py-4',
          scrollAreaClass,
        )}
      >
        {group ? (
          <>
            <header className="grid grid-cols-1 gap-1">
              <h2 className="flex min-w-0 items-center gap-2 font-heading text-lg font-bold">
                {Icon ? (
                  <Icon className="size-4.5 shrink-0 text-brand" />
                ) : null}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {group.name}
                </span>
              </h2>
              {recipe?.description ? (
                <p className="text-sm text-muted-foreground">
                  {recipe.description}
                </p>
              ) : null}
              {recipe ? (
                <button
                  type="button"
                  // Kept in place while hidden, so the settings never jump.
                  className={cn(
                    'inline-flex w-fit items-center gap-1 text-xs font-semibold whitespace-nowrap text-brand outline-none hover:underline focus-visible:underline',
                    !changed && 'invisible',
                  )}
                  onClick={() =>
                    applyQuickRecipe(
                      recipe,
                      combinesPhotos(recipe.steps) ? [photo.id] : undefined,
                    )
                  }
                >
                  <RotateCcwIcon className="size-3.5" />
                  Reset all
                </button>
              ) : null}
            </header>
            {look ? (
              <PropControl
                id={`strength-${group.id}`}
                spec={STRENGTH}
                value={group.strength ?? 100}
                onChange={(value) =>
                  group.presetId &&
                  setQuickStrength(group.presetId, Number(value))
                }
                footer={<KnobEnds ends={['Subtle', 'Full']} />}
              />
            ) : null}
            <KnobForm
              steps={steps.map((step) => ({
                id: step.id,
                request: step,
                knobs: step.knobs,
              }))}
              onChange={(index, values) =>
                group.presetId && editQuickStep(group.presetId, index, values)
              }
            />
          </>
        ) : (
          <header className="grid grid-cols-1 gap-1">
            <h2 className="font-heading text-lg font-bold">Pick a look</h2>
            <p className="text-sm text-muted-foreground">
              Choose one below.{' '}
              {count > 1
                ? `It goes on all ${count} photos.`
                : 'It shows on your photo right away.'}
            </p>
          </header>
        )}
        <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">
            {photo.steps.length} {photo.steps.length === 1 ? 'step' : 'steps'}
          </span>
          <button
            type="button"
            onClick={openInPro}
            className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-brand outline-none hover:underline focus-visible:underline"
          >
            See every step in Pro
            <ArrowRightIcon className="size-3.5" />
          </button>
        </p>
      </div>
      <SaveBar photoId={photo.id} />
    </aside>
  );
}
