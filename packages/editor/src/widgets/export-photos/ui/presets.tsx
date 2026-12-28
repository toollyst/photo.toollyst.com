'use client';

import type { ExportSettings } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { toast } from '@photo/ui/components/toast';
import { EllipsisIcon } from 'lucide-react';
import { useState } from 'react';

import {
  bringKeptLogo,
  removeExportPreset,
  saveExportPreset,
} from '../../../features/download-image';
import { translate, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { DeletedRow, NameRow } from '../../../shared/ui/kept-rows';
import { Section } from '../../../shared/ui/split-dialog';
import { summaryOf } from '../lib/words';
import { LAST, type useChoice } from '../model/use-choice';

const cantKeep = (error: unknown) => {
  toast.add({
    type: 'error',
    title: translate('Couldn’t save the preset'),
    description:
      error instanceof Error
        ? translate(error.message.replace(/^[^:]*: /, ''))
        : undefined,
  });
};

/** Keeps settings by a name; what is wrong with the name, or null. */
async function keep(name: string, settings: ExportSettings) {
  try {
    const kept = await saveExportPreset(name, settings);
    return kept ? null : translate('One of the app’s own has this name.');
  } catch (error) {
    cantKeep(error);
    return null;
  }
}

/** The presets: one pressed is the one, one ticked goes with the others. */
export function Presets({ choice }: { choice: ReturnType<typeof useChoice> }) {
  const t = useT();
  /** The one called otherwise now; the empty name: a new one. */
  const [naming, setNaming] = useState<string | null>(null);
  const [gone, setGone] = useState<{
    name: string;
    settings: ExportSettings;
  } | null>(null);
  const { all, on, shown, runs } = choice;
  const settingsOf = (name: string) =>
    runs.find((run) => run.name === name)?.settings;
  const isTaken = (name: string) =>
    all.some(
      (each) =>
        each.name.toLowerCase() === name.toLowerCase() && each.name !== naming,
    );

  const remove = async (name: string, settings: ExportSettings) => {
    try {
      // Its logo goes with it, and is here should it come back.
      if (settings.watermark?.logo) {
        await bringKeptLogo(settings.watermark.logo).catch(() => {});
      }
      await removeExportPreset(name);
      choice.reload();
      setGone({ name, settings });
    } catch (error) {
      cantKeep(error);
    }
  };

  return (
    <Section title={t('Presets')}>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {all.map(({ name, isOwn, settings }) => {
          const label = name === LAST ? t('As last time') : t(name);
          const isOn = on.includes(name);
          if (naming === name && isOwn) {
            return (
              <li key={name}>
                <NameRow
                  label={t('Preset name')}
                  name={name}
                  onCancel={() => setNaming(null)}
                  onName={async (next) => {
                    if (next === name) {
                      setNaming(null);
                      return null;
                    }
                    if (isTaken(next)) {
                      return translate(
                        'There is a preset by that name already.',
                      );
                    }
                    const refused = await keep(next, settings);
                    if (refused) return refused;
                    await removeExportPreset(name).catch(cantKeep);
                    setNaming(null);
                    choice.reload(next);
                    return null;
                  }}
                />
              </li>
            );
          }
          return (
            <li
              key={name}
              className={cn(
                'flex min-w-0 items-center gap-1 rounded-lg pl-2',
                shown === name && 'bg-accent text-accent-foreground',
              )}
            >
              <Checkbox
                aria-label={t('Export with {name}', { name: label })}
                checked={isOn}
                onCheckedChange={() => choice.toggle(name)}
              />
              <button
                type="button"
                aria-pressed={shown === name}
                onClick={() => choice.pick(name)}
                className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-1.5 py-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="text-(length:--text-ui) [overflow-wrap:anywhere]">
                  {label}
                  {choice.isChanged(name) ? ` · ${t('changed')}` : ''}
                </span>
                <span className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">
                  {summaryOf(settingsOf(name) ?? settings, t)}
                </span>
              </button>
              {isOwn ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('More for {name}', { name: label })}
                        className="mr-0.5 shrink-0 text-muted-foreground pointer-coarse:size-11"
                      />
                    }
                  >
                    <EllipsisIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-max">
                    {choice.isChanged(name) ? (
                      <DropdownMenuItem
                        onClick={() =>
                          void keep(name, settingsOf(name) ?? settings).then(
                            () => choice.reload(name),
                          )
                        }
                      >
                        {t('Save the changes')}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onClick={() => setNaming(name)}>
                      {t('Rename')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => void remove(name, settings)}
                    >
                      {t('Delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          );
        })}
        {gone ? (
          <DeletedRow
            name={gone.name}
            onUndo={() => {
              setGone(null);
              void keep(gone.name, gone.settings).then(() => choice.reload());
            }}
          />
        ) : null}
      </ul>
      {naming === LAST ? (
        <NameRow
          label={t('Preset name')}
          onCancel={() => setNaming(null)}
          onName={async (name) => {
            if (isTaken(name)) {
              return translate('There is a preset by that name already.');
            }
            const refused = await keep(name, choice.settings);
            if (refused) return refused;
            setNaming(null);
            choice.reload(name);
            return null;
          }}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setNaming(LAST)}
          className="self-start pointer-coarse:h-11"
        >
          {t('Keep as a preset…')}
        </Button>
      )}
    </Section>
  );
}
