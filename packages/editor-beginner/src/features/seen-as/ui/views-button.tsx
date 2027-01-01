'use client';

import { nameWords, type SavedView, viewsOf } from '@photo/doc';
import {
  cn,
  type KeyCommand,
  type Photo,
  pressCommand,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Kbd } from '@photo/ui/components/kbd';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import {
  CheckIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';

import { useSeenAs, useSeenWay } from '../../../shared/model/stage/seen-as';
import { BarTile } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { SEEN_KEYS } from '../model/keys';
import { dropView, keepView, nameView, seeView } from '../model/saved-views';

const ROW =
  'h-8 w-full min-w-0 justify-start gap-2 rounded-md px-2 text-(length:--text-ui) font-normal whitespace-nowrap pointer-coarse:h-11';
const SMALL = 'size-8 shrink-0 rounded-md pointer-coarse:size-11';

/** One way to see the photo, checked while it is so. */
function Way({
  of,
  on,
  onDone,
}: {
  of: KeyCommand;
  /** Left out where it is done and over. */
  on?: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const key = keyOf(of.id);
  return (
    <Button
      variant="ghost"
      aria-pressed={on}
      className={ROW}
      onClick={() => {
        onDone();
        pressCommand(of.id);
      }}
    >
      <CheckIcon className={cn('size-4', !on && 'invisible')} />
      <span className="flex-1 text-left">{t(of.what)}</span>
      {key ? <Kbd className="pointer-coarse:hidden">{key}</Kbd> : null}
    </Button>
  );
}

function View({
  photo,
  view,
  onDone,
}: {
  photo: Photo;
  view: SavedView;
  onDone: () => void;
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  const name = nameWords(view.name, t);
  return (
    <li className="flex min-w-0 items-center">
      {naming ? (
        <NameField
          label={t('Name')}
          value={name}
          onChange={(next) => nameView(photo.id, view.id, next)}
          onDone={() => setNaming(false)}
          className="mx-1 h-7"
        />
      ) : (
        <Button
          variant="ghost"
          className={cn(ROW, 'h-auto min-h-8 flex-1 whitespace-normal')}
          onClick={() => {
            onDone();
            seeView(photo, view);
          }}
        >
          <span className="min-w-0 pl-6 text-left [overflow-wrap:anywhere]">
            {name}
          </span>
        </Button>
      )}
      <BarTile
        label={t('Rename {name}', { name })}
        onClick={() => setNaming(true)}
        icon={<PencilIcon className="size-3.5" />}
        className={SMALL}
      />
      <BarTile
        label={t('Remove {name}', { name })}
        onClick={() => dropView(photo.id, view.id)}
        icon={<Trash2Icon className="size-3.5" />}
        className={SMALL}
      />
    </li>
  );
}

/**
 * Every other way to look at the photo, in one place of the top bar: what
 * can be beside it or round it (`more`), how it is drawn, and the views kept
 * to come back to.
 */
export function ViewsButton({
  photo,
  more,
}: {
  photo: Photo;
  more: readonly KeyCommand[];
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const way = useSeenWay(photo);
  const { inside, eyes, tiled, marks, over } = useSeenAs();
  const views = viewsOf(photo);
  const done = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <BarTile
            label={t('Ways to see the photo')}
            pressed={!!(way || inside || eyes || tiled || marks || over)}
            icon={<EyeIcon className="size-[18px]" />}
            className="pointer-coarse:size-11"
          />
        }
      />
      <PopoverContent
        align="end"
        aria-label={t('Ways to see the photo')}
        className="grid max-h-[min(40rem,var(--available-height))] w-max min-w-72 max-w-[min(26rem,90vw)] grid-cols-1 gap-0 overflow-y-auto p-1.5 font-studio scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        {more.map((each) => (
          <Way key={each.id} of={each} onDone={done} />
        ))}
        <hr className="my-1.5 border-border" />
        <Way of={SEEN_KEYS.only} on={way?.of === 'only'} onDone={done} />
        <Way of={SEEN_KEYS.lines} on={way?.of === 'lines'} onDone={done} />
        <Way of={SEEN_KEYS.pixels} on={way?.of === 'pixels'} onDone={done} />
        <Way of={SEEN_KEYS.print} onDone={done} />
        <hr className="my-1.5 border-border" />
        <Way of={SEEN_KEYS.tiled} on={tiled} onDone={done} />
        <Way of={SEEN_KEYS.over} on={!!over} onDone={done} />
        <Way of={SEEN_KEYS.marks} on={marks} onDone={done} />
        <Way of={SEEN_KEYS.inside} on={inside} onDone={done} />
        <hr className="my-1.5 border-border" />
        <Way of={SEEN_KEYS.protan} on={eyes === 'protan'} onDone={done} />
        <Way of={SEEN_KEYS.deutan} on={eyes === 'deutan'} onDone={done} />
        <Way of={SEEN_KEYS.tritan} on={eyes === 'tritan'} onDone={done} />
        <hr className="my-1.5 border-border" />
        {views.length ? (
          <ul aria-label={t('Kept views')} className="m-0 list-none p-0">
            {views.map((view) => (
              <View key={view.id} photo={photo} view={view} onDone={done} />
            ))}
          </ul>
        ) : null}
        <Button variant="ghost" className={ROW} onClick={() => keepView(photo)}>
          <PlusIcon className="size-4" />
          {t(SEEN_KEYS.keep.what)}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
