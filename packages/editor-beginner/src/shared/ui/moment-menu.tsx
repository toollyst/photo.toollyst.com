'use client';

import { namedSnapshots, nameWords, wayOf } from '@photo/doc';
import { historyOf, type Photo, usePhotoStore, useT } from '@photo/editor';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from '@photo/ui/components/dropdown-menu';
import { HistoryIcon } from 'lucide-react';

import {
  entryWords,
  type Moment,
  momentKey,
  OPENED,
} from '../model/stage/moments';

/** As many edits as a menu offers, the last first: the rest are in the history. */
const EDITS = 12;

const ITEM = 'pointer-coarse:min-h-11';

/**
 * The moments of a photo to pick from, in a menu: as it was opened, its
 * snapshots, the last of its edits. `onHistory` shows the others.
 */
export function MomentItems({
  photo,
  moment,
  onPick,
  onHistory,
}: {
  photo: Photo;
  /** The one picked now. */
  moment: Moment;
  onPick: (moment: Moment) => void;
  onHistory: () => void;
}) {
  const t = useT();
  // As it is while the menu is open.
  const way = wayOf(historyOf(usePhotoStore.getState(), photo.id));
  const edits = way.slice(-EDITS).reverse();
  const snapshots = namedSnapshots(photo.snapshots ?? []).reverse();
  const all: Moment[] = [
    OPENED,
    ...snapshots.map(({ id }) => ({ kind: 'snapshot', id }) as const),
    ...edits.map(({ id }) => ({ kind: 'entry', id }) as const),
  ];
  const item = (of: Moment, name: string) => (
    <DropdownMenuRadioItem
      key={momentKey(of)}
      value={momentKey(of)}
      closeOnClick
      className={ITEM}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
    </DropdownMenuRadioItem>
  );
  return (
    <>
      <DropdownMenuRadioGroup
        value={momentKey(moment)}
        onValueChange={(key: string) => {
          const picked = all.find((each) => momentKey(each) === key);
          if (picked) onPick(picked);
        }}
      >
        {item(OPENED, t('As opened'))}
        {snapshots.length ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('Snapshots')}</DropdownMenuLabel>
            {snapshots.map(({ id, name }) =>
              item({ kind: 'snapshot', id }, nameWords(name, t)),
            )}
          </DropdownMenuGroup>
        ) : null}
        {edits.length ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('Last edits')}</DropdownMenuLabel>
            {edits.map((entry) =>
              item({ kind: 'entry', id: entry.id }, entryWords(entry, t)),
            )}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuRadioGroup>
      {way.length > EDITS ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onHistory} className={ITEM}>
            <HistoryIcon />
            {t('Older edits, in the history')}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}
