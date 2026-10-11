'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@photo/ui/components/alert-dialog';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { IconButton } from '@photo/ui-fields';
import { BookmarkIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { loadWorks, useWorksStore, worksKept } from '../../../entities/work';
import {
  copyRecipeLink,
  type UserPreset,
  usePresetStore,
} from '../../../features/presets';
import { setWorksKept } from '../../../features/works';
import { hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import {
  SettingsGroup,
  SettingsNote,
  SettingsRow,
} from '../../../shared/settings';

/** Keeping works in Recent: turning it off forgets them, so it asks first. */
function KeepWork() {
  const t = useT();
  const works = useWorksStore((s) => s.works);
  // Read after mount: the static HTML never depends on the device.
  const [kept, setKept] = useState<boolean | null>(null);
  // How many works it would forget, while it asks (kept as it closes).
  const [asking, setAsking] = useState<number | null>(null);
  useEffect(() => {
    setKept(worksKept());
    if (!useWorksStore.getState().works) void loadWorks().catch(() => {});
  }, []);
  const count = works?.length ?? 0;
  const turn = (on: boolean) => {
    setKept(on);
    void setWorksKept(on);
  };
  return (
    <SettingsRow className="py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <label htmlFor="settings-keep-work" className="whitespace-nowrap">
          {t('Keep my work in Recent')}
          {kept && count > 0 ? (
            <span className="text-faint">
              {' · '}
              {asking === 1
                ? t('1 work')
                : t('{count} works', { count: String(count) })}
            </span>
          ) : null}
        </label>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Layers and a small picture, on {device}. Never a copy of your photo: it opens from where it is.',
            { device: t(hostWords().device) },
          )}
        </p>
      </div>
      <Switch
        id="settings-keep-work"
        checked={kept ?? false}
        disabled={kept === null}
        onCheckedChange={(on) => {
          if (!on && count > 0) setAsking(count);
          else turn(on);
        }}
      />
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Stop keeping your work?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === 1
                ? t(
                    'The 1 work in Recent goes from {device}. Your photos stay where they are.',
                    { device: t(hostWords().device) },
                  )
                : t(
                    'The {count} works in Recent go from {device}. Your photos stay where they are.',
                    { count: String(asking), device: t(hostWords().device) },
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(null);
                turn(false);
              }}
            >
              {t('Stop keeping')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsRow>
  );
}

/**
 * The recipes saved on this device: a link to each, or deleting it. A
 * deleted one can come back from its line in the list (a toast's Undo is
 * out of reach under the dialog).
 */
function MyRecipes() {
  const t = useT();
  const recipes = usePresetStore((s) => s.userPresets);
  const [deleted, setDeleted] = useState<UserPreset | null>(null);
  useEffect(() => usePresetStore.getState().load(), []);
  return (
    <SettingsGroup title={t('My recipes')}>
      {deleted ? (
        <SettingsRow className="pr-1.5">
          <span
            role="status"
            className="min-w-0 flex-1 text-muted-foreground [overflow-wrap:anywhere]"
          >
            {t('Deleted “{name}”', { name: deleted.name })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-[13px] text-brand"
            onClick={() => {
              usePresetStore.getState().save(deleted.name, deleted.steps);
              setDeleted(null);
            }}
          >
            {t('Undo')}
          </Button>
        </SettingsRow>
      ) : null}
      {recipes.length ? (
        <ul
          aria-label={t('My recipes')}
          className="m-0 flex list-none flex-col gap-1.5 p-0"
        >
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <SettingsRow className="min-h-12 py-1.5 pr-1.5 pl-1.5">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/15 text-brand"
                >
                  <BookmarkIcon className="size-4" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="[overflow-wrap:anywhere]">
                    {recipe.name}
                  </span>
                  <span className="text-xs whitespace-nowrap text-faint">
                    {recipe.steps.length === 1
                      ? t('1 layer')
                      : t('{count} layers', {
                          count: String(recipe.steps.length),
                        })}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2.5 text-[13px] font-normal text-muted-foreground"
                  aria-label={t('Copy a link to {name}', { name: recipe.name })}
                  onClick={() => void copyRecipeLink(recipe)}
                >
                  {t('Copy link')}
                </Button>
                <IconButton
                  size="icon-sm"
                  className="text-muted-foreground"
                  label={t('Delete {name}', { name: recipe.name })}
                  icon={<Trash2Icon />}
                  onClick={() => {
                    usePresetStore.getState().remove(recipe.id);
                    setDeleted(recipe);
                  }}
                />
              </SettingsRow>
            </li>
          ))}
        </ul>
      ) : deleted ? null : (
        <SettingsRow>
          <span className="text-muted-foreground [overflow-wrap:anywhere]">
            {t('No recipes yet. A recipe link you open is kept here.')}
          </span>
        </SettingsRow>
      )}
      <SettingsNote>
        {t('A link carries the recipe itself, never your photo.')}
      </SettingsNote>
    </SettingsGroup>
  );
}

/** Your work: keeping it in Recent, and your recipes. */
export function WorkPane() {
  return (
    <>
      <KeepWork />
      <MyRecipes />
    </>
  );
}
