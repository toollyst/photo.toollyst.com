'use client';

import { sameData } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { toast } from '@photo/ui/components/toast';
import { EllipsisIcon } from 'lucide-react';
import { useState } from 'react';

import { translate, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { DeletedRow, NameRow } from '../../../shared/ui/kept-rows';
import { Section } from '../../../shared/ui/split-dialog';
import { type KindId, kindOf, type PageSettings } from '../model/page-kinds';
import {
  keepTemplates,
  type OwnTemplate,
  ownTemplates,
} from '../model/page-templates';

/** The templates of a kind: the app's, then the person's own, which can be called otherwise, deleted and brought back. */
export function Templates<Id extends KindId>({
  id,
  settings,
  onChange,
}: {
  id: Id;
  settings: PageSettings[Id];
  onChange: (settings: PageSettings[Id]) => void;
}) {
  const t = useT();
  const kind = kindOf(id);
  const [own, setOwn] = useState(() => ownTemplates(id));
  /** The one called otherwise now, by its place; -1: a new one. */
  const [naming, setNaming] = useState<number | null>(null);
  const [gone, setGone] = useState<{
    at: number;
    template: OwnTemplate<Id>;
  } | null>(null);

  const keep = (next: OwnTemplate<Id>[]) => {
    try {
      keepTemplates(id, next);
      setOwn(next);
      return true;
    } catch {
      toast.add({
        type: 'error',
        title: translate('Couldn’t save the template'),
      });
      return false;
    }
  };
  const taken = (name: string, but: number) =>
    [...kind.templates.map((each) => t(each.name)), ...own.map((e) => e.name)]
      .filter((_, index) => index !== kind.templates.length + but)
      .some((each) => each.toLowerCase() === name.toLowerCase());
  const refused = () => translate('There is a template by that name already.');

  const row = (name: string, use: PageSettings[Id], at: number | null) => {
    const isOn = sameData(use, settings);
    return (
      <li
        key={`${at === null ? 'app' : 'own'}:${name}`}
        className={cn(
          'flex min-w-0 items-center rounded-lg',
          isOn && 'bg-accent text-accent-foreground',
        )}
      >
        <button
          type="button"
          aria-pressed={isOn}
          onClick={() => onChange(use)}
          className="min-h-8 min-w-0 flex-1 rounded-lg px-2.5 py-1 text-left text-(length:--text-ui) outline-none [overflow-wrap:anywhere] hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {name}
        </button>
        {at === null ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('More for {name}', { name })}
                  className="mr-0.5 shrink-0 text-muted-foreground pointer-coarse:size-11"
                />
              }
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-max">
              {isOn ? null : (
                <DropdownMenuItem
                  onClick={() => keep(own.with(at, { name, settings }))}
                >
                  {t('Make it as it is now')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setNaming(at)}>
                {t('Rename')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  const template = own[at];
                  if (keep(own.toSpliced(at, 1))) setGone({ at, template });
                }}
              >
                {t('Delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </li>
    );
  };

  return (
    <Section title={t('Templates')}>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {kind.templates.map((each) =>
          row(t(each.name), kind.using(each.settings, settings), null),
        )}
        {own.map((each, at) =>
          naming === at ? (
            <li key={`own:${each.name}`}>
              <NameRow
                label={t('Template name')}
                name={each.name}
                onCancel={() => setNaming(null)}
                onName={async (name) => {
                  if (taken(name, at)) return refused();
                  keep(own.with(at, { ...each, name }));
                  setNaming(null);
                  return null;
                }}
              />
            </li>
          ) : (
            row(each.name, each.settings, at)
          ),
        )}
        {gone ? (
          <DeletedRow
            name={gone.template.name}
            onUndo={() => {
              keep(own.toSpliced(gone.at, 0, gone.template));
              setGone(null);
            }}
          />
        ) : null}
      </ul>
      {naming === -1 ? (
        <NameRow
          label={t('Template name')}
          onCancel={() => setNaming(null)}
          onName={async (name) => {
            if (taken(name, -1)) return refused();
            keep([...own, { name, settings }]);
            setNaming(null);
            return null;
          }}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setNaming(-1)}
          className="self-start pointer-coarse:h-11"
        >
          {t('Keep as a template…')}
        </Button>
      )}
    </Section>
  );
}
