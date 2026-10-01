'use client';

import { type FormValues, prop } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import {
  ArrowRightIcon,
  DownloadIcon,
  FolderArchiveIcon,
  LinkIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  inputAt,
  outputOf,
  type Photo,
  type Step,
  usePhotoStore,
} from '../../../entities/photo';
import { useAppViewStore } from '../../../features/app-view';
import { freeWhereItWas } from '../../../features/canvas-handles';
import {
  downloadAllPhotos,
  downloadOutput,
  downloadOutputTiles,
  fileFor,
  SAVE_FOR,
  type SaveFor,
} from '../../../features/download-image';
import {
  applyQuickRecipe,
  combinesPhotos,
  copyRecipeLink,
  editQuickStep,
  isLook,
  quickGroupOf,
  quickRecipeChanged,
  quickStepsOf,
  setQuickStrength,
  toolOfRecipe,
  usePresetStore,
} from '../../../features/presets';
import { KnobEnds, KnobForm, PropControl } from '../../../features/step-form';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  stripExtension,
} from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';
import { settings } from '../../../shared/platform';
import { IconButton } from '../../../shared/ui/icon-button';
import { scrollAreaClass } from '../../../shared/ui/panel';
import { ADJUST_PANEL_ID } from '../lib/ids';
import { onPhotoInput } from '../lib/on-photo';
import { findRecipe } from '../lib/recipes';

const EMPTY = new Blob();

/** One slider for how much of a look shows, for recipes that are only a look. */
const STRENGTH = prop.number({
  label: 'Strength',
  default: 100,
  min: 0,
  max: 100,
  unit: '%',
  slider: true,
});

const SAVE_FOR_KEY = 'toollyst:save-for';

function readSaveFor(): SaveFor | null {
  try {
    const saved = settings().get(SAVE_FOR_KEY);
    return SAVE_FOR.find((option) => option.id === saved)?.id ?? null;
  } catch {
    return null;
  }
}

type SavedFile = { width: number; height: number; type: string; size: number };

/** The size and type of the file `saveFor` makes from this output, once made. */
function useSavedFile(
  photo: Photo | undefined,
  output: Blob,
  saveFor: SaveFor,
  ready: boolean,
): SavedFile | null {
  const [file, setFile] = useState<(SavedFile & { key: string }) | null>(null);
  useEffect(() => {
    if (saveFor === 'original' || !ready || !photo) return;
    let live = true;
    fileFor(photo, output, saveFor)
      .then(async (blob) => {
        const bitmap = await createImageBitmap(blob);
        const info = {
          width: bitmap.width,
          height: bitmap.height,
          type: blob.type,
          size: blob.size,
          key: saveFor,
        };
        bitmap.close();
        if (live) setFile(info);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [photo, output, saveFor, ready]);
  // While a new file is made, the last one for this choice stands in.
  return file?.key === saveFor ? file : null;
}

/** Tells the panel how tall the save bar is, as `--quick-save-h`. */
function keepRoom(bar: HTMLDivElement | null) {
  const panel = bar?.parentElement;
  if (!bar || !panel) return;
  const observer = new ResizeObserver(() =>
    panel.style.setProperty('--quick-save-h', `${bar.offsetHeight}px`),
  );
  observer.observe(bar);
  return () => observer.disconnect();
}

/** Where the photos are going, what they save as, and the button that saves them. */
function SaveBar({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const computing = usePhotoStore((s) => s.computing[photoId] ?? false);
  const count = usePhotoStore((s) => s.order.length);
  const [busy, setBusy] = useState(false);
  const [saveFor, setSaveFor] = useState<SaveFor>('original');
  // Remembered in this browser; read after mount, like the static HTML.
  useEffect(() => {
    const saved = readSaveFor();
    if (saved) setSaveFor(saved);
  }, []);
  const pickSaveFor = (next: SaveFor) => {
    setSaveFor(next);
    try {
      settings().set(SAVE_FOR_KEY, next);
    } catch {
      // Storage blocked: the choice holds until the page closes.
    }
  };
  const output = photo ? outputOf(photo, results) : null;
  const tiles = results?.tiles ?? [];
  const document = results?.document;
  // PDFs and split outputs save as they are.
  const choosable = !document && !tiles.length;
  const made = useSavedFile(
    photo,
    output?.blob ?? EMPTY,
    choosable ? saveFor : 'original',
    !!output && !computing,
  );
  if (!photo || !output) return null;
  const shown =
    choosable && saveFor !== 'original'
      ? made
      : {
          width: output.width,
          height: output.height,
          type: output.type,
          size: document?.blob.size ?? output.size,
        };

  const save = async () => {
    setBusy(true);
    try {
      if (count > 1) await downloadAllPhotos(saveFor);
      else if (tiles.length && !document) {
        await downloadOutputTiles(photoId, stripExtension(photo.name));
      } else await downloadOutput(photoId, saveFor);
    } finally {
      setBusy(false);
    }
  };

  return (
    // On phones the page scrolls; the button stays at the bottom of the
    // screen, and the panel keeps room for it under its last setting.
    <div
      ref={keepRoom}
      className="grid shrink-0 grid-cols-1 gap-3 border-t bg-sidebar px-4 pt-3 pb-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] max-lg:shadow-[0_-4px_12px_rgb(0_0_0/0.06)]"
    >
      {choosable ? (
        <ToggleGroup
          aria-label="Save for"
          variant="outline"
          size="sm"
          spacing={0}
          className="w-full"
          value={[saveFor]}
          onValueChange={(next) => {
            const picked = SAVE_FOR.find((option) => option.id === next[0]);
            if (picked) pickSaveFor(picked.id);
          }}
        >
          {SAVE_FOR.map((option) => (
            <ToggleGroupItem
              key={option.id}
              value={option.id}
              aria-label={`${option.label}, ${option.note}`}
              className="grid h-auto min-w-0 flex-1 gap-0.5 py-1.5 leading-tight whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
            >
              <span className="text-xs font-semibold">{option.label}</span>
              <span className="font-mono text-[10px] font-normal text-muted-foreground">
                {option.note}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      <p
        aria-live="polite"
        className="flex min-h-4 flex-wrap justify-between gap-x-3 font-mono text-[11.5px] text-muted-foreground"
      >
        {shown ? (
          <>
            <span>
              {formatDimensions(shown.width, shown.height)} ·{' '}
              {document ? 'PDF' : formatImageType(shown.type)}
            </span>
            <span>
              {formatBytes(shown.size)}
              {count > 1 ? ' this photo' : ''}
            </span>
          </>
        ) : (
          <span>Making the file…</span>
        )}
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

/**
 * Text set to go Anywhere starts its box where it was drawn, on each photo,
 * not in the middle.
 */
const placedWhereItWas = (photo: Photo, step: Step, values: FormValues) => {
  const index = photo.steps.findIndex((s) => s.id === step.id);
  const { results } = usePhotoStore.getState();
  return freeWhereItWas(
    step,
    values,
    inputAt(photo, results[photo.id], index + 1),
  );
};

/** Quick view's side: the recipe on the photos and the few settings it pins. */
export function QuickPanel({
  photoId,
  ad,
  className,
}: {
  photoId: string;
  /** Kept under the settings, apart from the Download button. */
  ad?: React.ReactNode;
  className?: string;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const count = usePhotoStore((s) => s.order.length);
  const userPresets = usePresetStore((s) => s.userPresets);
  const results = usePhotoStore((s) => s.results[photoId]);
  if (!photo) return null;
  const onPhoto = onPhotoInput(photo, results);
  const group = quickGroupOf(photo);
  const steps = quickStepsOf(photo);
  const recipe = findRecipe(group?.presetId, userPresets);
  // A tool on its own is dialed by its own settings; Strength is a recipe's.
  const look = !!group && !toolOfRecipe(group.presetId) && isLook(steps);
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
      id={ADJUST_PANEL_ID}
      aria-label="Adjust"
      className={cn(
        'flex min-h-0 flex-col bg-sidebar max-lg:pb-(--quick-save-h)',
        className,
      )}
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
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {group.name}
                </span>
                {recipe?.mine ? (
                  // Your own recipe, for someone else's photos.
                  <IconButton
                    size="icon-xs"
                    className="shrink-0"
                    label="Copy a link to this recipe"
                    icon={<LinkIcon />}
                    onClick={() => void copyRecipeLink(recipe)}
                  />
                ) : null}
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
              onPhoto={
                onPhoto
                  ? { stepId: onPhoto.step.id, key: onPhoto.key }
                  : undefined
              }
              onChange={(index, changes) =>
                group.presetId &&
                editQuickStep(group.presetId, index, changes, placedWhereItWas)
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
            {photo.steps.length} {photo.steps.length === 1 ? 'layer' : 'layers'}
          </span>
          <button
            type="button"
            onClick={openInPro}
            className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-brand outline-none hover:underline focus-visible:underline"
          >
            See every layer in Pro
            <ArrowRightIcon className="size-3.5" />
          </button>
        </p>
      </div>
      {ad ? <div className="shrink-0 border-t px-2.5 py-3">{ad}</div> : null}
      <SaveBar photoId={photo.id} />
    </aside>
  );
}
