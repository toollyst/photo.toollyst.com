'use client';

import {
  applyQuickRecipe,
  combinesPhotos,
  openPhotosFromPicker,
  outputOf,
  type Photo,
  quickGroupOf,
  removeQuickRecipe,
  scrollAreaClass,
  stepsAreHeavy,
  usePhotoStore,
  usePresetStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { cn } from '@photo/ui/lib/utils';
import { ImageOffIcon, LoaderCircleIcon, PlusIcon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useRecipeThumb } from '../lib/recipe-thumbs';
import {
  examplePreview,
  type Recipe,
  recipeOfTool,
  recipeTabs,
} from '../lib/recipes';

const rowClass = cn(
  'flex min-w-0 gap-2.5 overflow-x-auto px-3',
  scrollAreaClass,
  'overflow-y-hidden',
);

function PhotoThumb({ photo, active }: { photo: Photo; active: boolean }) {
  const t = useT();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const output = outputOf(photo, results);
  return (
    <li className="group/thumb relative shrink-0">
      <button
        type="button"
        aria-current={active}
        aria-label={photo.name}
        title={photo.name}
        onClick={() => usePhotoStore.getState().openPhoto(photo.id)}
        className="relative block size-12 overflow-hidden rounded-xl border bg-checkerboard outline-none focus-visible:ring-2 focus-visible:ring-ring/40 aria-[current=true]:ring-2 aria-[current=true]:ring-brand"
      >
        <Image
          src={output.thumbUrl}
          alt=""
          fill
          unoptimized
          className="object-cover"
        />
        {computing ? (
          <span className="absolute inset-0 grid place-items-center bg-background/60">
            <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
          </span>
        ) : null}
      </button>
      <button
        type="button"
        aria-label={t('Remove {name}', { name: photo.name })}
        onClick={() => usePhotoStore.getState().removePhoto(photo.id)}
        className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-foreground text-background opacity-0 outline-none group-focus-within/thumb:opacity-100 group-hover/thumb:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/40 max-lg:opacity-100"
      >
        <XIcon className="size-3" strokeWidth={3} />
      </button>
    </li>
  );
}

/** The open photos. The recipe goes on all of them. */
function PhotoTray() {
  const t = useT();
  const order = usePhotoStore((s) => s.order);
  const photos = usePhotoStore((s) => s.photos);
  const activeId = usePhotoStore((s) => s.activeId);
  const count = order.length;
  return (
    <div className="flex min-w-0 items-center gap-3 border-t bg-sidebar py-2.5 pl-3">
      <p className="grid shrink-0 text-xs leading-tight text-muted-foreground">
        <span className="font-semibold whitespace-nowrap text-foreground">
          {count === 1 ? t('1 photo') : t('{count} photos', { count })}
        </span>
        <span className="whitespace-nowrap">
          {count === 1
            ? t('Add more to edit together')
            : t('The look goes on all')}
        </span>
      </p>
      <ul aria-label={t('Open photos')} className={cn(rowClass, 'py-1.5 pl-1')}>
        {order.map((id) =>
          photos[id] ? (
            <PhotoThumb key={id} photo={photos[id]} active={id === activeId} />
          ) : null,
        )}
        <li className="shrink-0">
          <button
            type="button"
            aria-label={t('Add photos')}
            title={t('Add photos')}
            onClick={() => void openPhotosFromPicker()}
            className="grid size-12 place-items-center rounded-xl border-[1.5px] border-dashed text-muted-foreground outline-none transition-colors hover:border-brand/50 hover:bg-brand/5 hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <PlusIcon className="size-4" />
          </button>
        </li>
      </ul>
    </div>
  );
}

const cardClass =
  'group/card grid shrink-0 justify-items-center gap-1.5 rounded-2xl p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/40';
const thumbClass =
  'relative grid size-20 place-items-center overflow-hidden rounded-xl border bg-checkerboard transition-[box-shadow,transform] group-hover/card:-translate-y-0.5 group-aria-pressed/card:ring-2 group-aria-pressed/card:ring-brand motion-reduce:transition-none';
const nameClass =
  'text-xs font-medium whitespace-nowrap group-aria-pressed/card:text-brand';

function RecipeCard({
  photo,
  recipe,
  current,
}: {
  photo: Photo;
  recipe: Recipe;
  current: boolean;
}) {
  const t = useT();
  const heavy = stepsAreHeavy(recipe.steps);
  const example = examplePreview.get(recipe.id);
  const rendered = useRecipeThumb(photo, heavy ? null : recipe);
  const url = heavy ? example : rendered.url;
  return (
    <li className="shrink-0">
      <button
        type="button"
        aria-pressed={current}
        tabIndex={current ? 0 : -1}
        data-recipe={recipe.id}
        onClick={() => applyQuickRecipe(recipe)}
        className={cardClass}
      >
        <span className={thumbClass}>
          {url ? (
            <Image
              src={url}
              alt=""
              fill
              unoptimized
              className="object-contain"
            />
          ) : rendered.failed ? (
            <ImageOffIcon className="size-5 text-muted-foreground" />
          ) : heavy ? (
            <recipe.icon className="size-6 text-muted-foreground" />
          ) : (
            <span className="size-full animate-pulse bg-muted motion-reduce:animate-none" />
          )}
        </span>
        <span className={nameClass}>{t(recipe.name)}</span>
      </button>
    </li>
  );
}

/** Ready-made recipes, each shown on the user's own photo. */
function RecipeReel({ photo }: { photo: Photo }) {
  const t = useT();
  const userPresets = usePresetStore((s) => s.userPresets);
  const [tabId, setTabId] = useState('all');
  const reel = useRef<HTMLUListElement>(null);
  useEffect(() => usePresetStore.getState().load(), []);
  const tabs = recipeTabs(userPresets);
  const tab = tabs.find((item) => item.id === tabId) ?? tabs[0];
  const current = quickGroupOf(photo)?.presetId;
  // A tool from its tool page stays in reach while other looks are tried.
  const tool = recipeOfTool(current);
  const [seenTool, setSeenTool] = useState(tool);
  if (tool && tool.id !== seenTool?.id) setSeenTool(tool);
  const pinned = seenTool && !combinesPhotos(seenTool.steps) ? [seenTool] : [];

  const shown = [...pinned, ...tab.recipes];
  // The reel is one tab stop: the worn card, or Original if it is not here.
  const worn = shown.some((recipe) => recipe.id === current);

  // ←/→ put on the recipe next to the one worn, like flipping through them.
  const browse = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const cards = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        'button[data-recipe]',
      ),
    ];
    const at = cards.findIndex(
      (card) => card.getAttribute('aria-pressed') === 'true',
    );
    const from = Math.max(0, at);
    const next = cards[Math.max(0, Math.min(cards.length - 1, from + step))];
    if (!next || next === cards[at]) return;
    next.click();
    next.focus();
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <section
      aria-label={t('Recipes')}
      className="grid min-w-0 grid-cols-1 border-t bg-background"
    >
      <div
        className={cn(
          rowClass,
          'items-center gap-0 border-b px-2 [scrollbar-width:none]',
        )}
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === tab.id}
            onClick={() => {
              setTabId(item.id);
              reel.current?.scrollTo({ left: 0 });
            }}
            className="relative h-9 shrink-0 px-2 text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase outline-none after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 hover:text-foreground focus-visible:text-foreground aria-pressed:text-foreground aria-pressed:after:bg-brand"
          >
            {t(item.label)}
            <span className="ml-1.5 font-mono text-[10.5px] font-normal tracking-normal">
              {item.recipes.length}
            </span>
          </button>
        ))}
        <span className="ml-auto shrink-0 pr-1 pl-3 text-[11px] whitespace-nowrap text-muted-foreground max-lg:hidden">
          {t('← → to browse')}
        </span>
      </div>
      <ul
        ref={reel}
        aria-label={t('{name} recipes', { name: t(tab.label) })}
        className={cn(rowClass, 'py-3')}
        onKeyDown={browse}
      >
        <li className="shrink-0">
          <button
            type="button"
            aria-pressed={!current}
            tabIndex={worn ? -1 : 0}
            data-recipe=""
            onClick={removeQuickRecipe}
            className={cardClass}
          >
            <span className={thumbClass}>
              <Image
                src={photo.source.thumbUrl}
                alt=""
                fill
                unoptimized
                className="object-contain"
              />
            </span>
            <span className={nameClass}>{t('Original')}</span>
          </button>
        </li>
        {shown.map((recipe) => (
          <RecipeCard
            key={recipe.id}
            photo={photo}
            recipe={recipe}
            current={recipe.id === current}
          />
        ))}
      </ul>
    </section>
  );
}

/** Under Quick's picture: the open photos, then the recipes to pick from. */
export function QuickStrip({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  return (
    <div className={cn('grid min-w-0 shrink-0 grid-cols-1', className)}>
      <PhotoTray />
      <RecipeReel photo={photo} />
    </div>
  );
}
