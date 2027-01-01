'use client';

import {
  photoNames,
  stripExtension,
  TokenField,
  today,
  useT,
  useWorksStore,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { NumberInput } from '@photo/ui-fields';
import { ArrowRightIcon } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';

import { askRename, rename, useRenameAsk } from '../model/rename';

/** Names photos at once, with what each will be called before it is. */
export function RenameDialog() {
  const ids = useRenameAsk((s) => s.ids);
  // What was asked stays as the dialog goes away.
  const [last, setLast] = useState(ids);
  if (ids && ids !== last) setLast(ids);
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) askRename(null);
      }}
    >
      <DialogContent className="max-h-[min(90svh,44rem)] grid-rows-[minmax(0,1fr)] font-studio sm:max-w-xl">
        {last ? <Names key={last.join()} ids={last} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Names({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const [template, setTemplate] = useState(() => {
    const one = ids.length === 1 ? ids[0] : null;
    const work = useWorksStore.getState().works?.find(({ id }) => id === one);
    return work ? stripExtension(work.name) : '{name}-{n:3}';
  });
  const [start, setStart] = useState(1);
  const shown = useDeferredValue(template);
  const names = useMemo(
    () => photoNames(ids, { template: shown, start }, today()),
    [ids, shown, start],
  );
  const changed = names.filter(({ name, next }) => name !== next).length;
  return (
    <form
      className="grid min-h-0 grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void rename(photoNames(ids, { template, start }, today()));
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {ids.length === 1
            ? t('Rename the photo')
            : t('Rename {count} photos', { count: ids.length })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'What they are called here and when exported. Your files keep their names.',
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3">
        <TokenField
          label={t('New name')}
          value={template}
          onChange={setTemplate}
        />
        {/\{n(:\d+)?\}/.test(template) ? (
          <div className="flex items-center justify-between gap-3 text-(length:--text-ui) whitespace-nowrap">
            <span>{t('Numbers from')}</span>
            <NumberInput
              label={t('Numbers from')}
              value={start}
              min={0}
              max={1_000_000}
              onChange={setStart}
            />
          </div>
        ) : null}
      </div>
      <ul
        aria-label={t('What they will be called')}
        className="m-0 list-none overflow-y-auto rounded-lg border border-border p-0 text-xs scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        {names.map(({ id, name, next }) => (
          <li
            key={id}
            className="grid min-h-9 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-border px-3 py-1.5 [contain-intrinsic-size:auto_36px] [content-visibility:auto] last:border-b-0"
          >
            <span className="text-muted-foreground [overflow-wrap:anywhere]">
              {name}
            </span>
            <ArrowRightIcon aria-hidden className="size-3.5 text-faint" />
            <span className="[overflow-wrap:anywhere]">{next}</span>
          </li>
        ))}
      </ul>
      <DialogFooter>
        <Button
          type="submit"
          disabled={!changed}
          className="pointer-coarse:h-11"
        >
          {t('Rename')}
        </Button>
      </DialogFooter>
    </form>
  );
}
