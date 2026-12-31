'use client';

import { compMissing, compNow, type LayerComp, nameWords } from '@photo/doc';
import { cn, compDocument, msg, type Photo, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  DownloadIcon,
  EllipsisIcon,
  ImageIcon,
  MessageSquareIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { useVersionPicture } from '../../../shared/lib/use/use-version-picture';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { OrderList } from '../../../shared/ui/order-list';
import { VersionPicture } from '../../../shared/ui/version-picture';
import {
  deleteComp,
  exportComps,
  lookAt,
  newComp,
  putComp,
  setComp,
  showComp,
} from '../model/comps';

/** The pixels of a row's picture: twice what it shows. */
const SIDE = 128;

const USES = [
  { use: 'visibility', name: msg('What shows') },
  { use: 'position', name: msg('Where it is') },
  { use: 'appearance', name: msg('How it looks') },
] as const;

const NONE: LayerComp[] = [];

function CompPicture({
  photo,
  comp,
  now,
}: {
  photo: Photo;
  comp: LayerComp;
  now: boolean;
}) {
  const { picture } = useVersionPicture(
    photo,
    { id: comp.id, make: (now) => compDocument(now, comp.id) },
    SIDE,
  );
  return (
    <span
      className={cn(
        'grid size-11 shrink-0 place-items-center overflow-hidden rounded-md bg-checkerboard',
        now && 'shadow-[0_0_0_2px_var(--brand)]',
      )}
    >
      {picture ? (
        <VersionPicture picture={picture} className="object-cover" />
      ) : (
        <ImageIcon className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

function CompMenu({
  photoId,
  comp,
  name,
  onWrite,
}: {
  photoId: string;
  comp: LayerComp;
  name: string;
  onWrite: (what: 'name' | 'comment') => void;
}) {
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('More about {name}', { name })}
            icon={<EllipsisIcon className="size-3.5" />}
            className="size-9 shrink-0 pointer-coarse:size-11"
          />
        }
      />
      <DropdownMenuContent
        align="end"
        className="w-max whitespace-nowrap pointer-coarse:**:[[role^=menuitem]]:min-h-11"
      >
        <DropdownMenuItem
          onClick={() => setComp(photoId, comp.id, { update: true })}
        >
          <RefreshCwIcon />
          {t('Make it as the layers are now')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onWrite('name')}>
          <PencilIcon />
          {t('Rename')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onWrite('comment')}>
          <MessageSquareIcon />
          {t('Note')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => exportComps(photoId, [comp])}>
          <DownloadIcon />
          {t('Export…')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {USES.map(({ use, name }) => (
          <DropdownMenuCheckboxItem
            key={use}
            checked={comp.uses[use]}
            onCheckedChange={(on) =>
              setComp(photoId, comp.id, { uses: { [use]: on } })
            }
          >
            {t(name)}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            lookAt(photoId, null);
            deleteComp(photoId, comp.id);
          }}
        >
          <Trash2Icon />
          {t('Delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CompRow({
  photo,
  comp,
  now,
  writing,
  onWrite,
}: {
  photo: Photo;
  comp: LayerComp;
  /** The layers are so now. */
  now: boolean;
  writing: 'name' | 'comment' | null;
  onWrite: (what: 'name' | 'comment' | null) => void;
}) {
  const t = useT();
  const name = nameWords(comp.name, t);
  const gone = compMissing(photo, comp);
  const kept = USES.filter(({ use }) => comp.uses[use]);
  const small = 'm-0 text-2xs text-muted-foreground [overflow-wrap:anywhere]';
  return (
    <div
      data-comp={comp.id}
      data-now={now || undefined}
      className="flex min-h-12 items-center gap-1 rounded-lg py-0.5"
    >
      {writing ? (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <CompPicture photo={photo} comp={comp} now={now} />
          <NameField
            key={writing}
            label={writing === 'name' ? t('Name') : t('Note')}
            value={writing === 'name' ? name : (comp.comment ?? '')}
            empty={writing === 'comment'}
            onChange={(next) => setComp(photo.id, comp.id, { [writing]: next })}
            onDone={() => onWrite(null)}
          />
        </span>
      ) : (
        <button
          type="button"
          aria-current={now || undefined}
          onClick={() => showComp(photo.id, comp)}
          onPointerEnter={(event) =>
            event.pointerType === 'mouse' && lookAt(photo.id, comp)
          }
          onPointerLeave={() => lookAt(photo.id, null)}
          onFocus={(event) =>
            event.currentTarget.matches(':focus-visible') &&
            lookAt(photo.id, comp)
          }
          onBlur={() => lookAt(photo.id, null)}
          className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <CompPicture photo={photo} comp={comp} now={now} />
          <span className="grid min-w-0 grid-cols-1 gap-0.5 py-1">
            <span className="text-(length:--text-ui) leading-4 [overflow-wrap:anywhere]">
              {name}
            </span>
            {comp.comment ? (
              <span className={small}>{comp.comment}</span>
            ) : null}
            {kept.length < USES.length ? (
              <span className={small}>
                {kept.length
                  ? t('Only: {what}', {
                      what: kept.map((each) => t(each.name)).join(', '),
                    })
                  : t('Brings nothing back')}
              </span>
            ) : null}
            {gone.length ? (
              <span className={cn(small, 'text-warning')}>
                {t('No longer there: {names}', {
                  names: gone.map((each) => nameWords(each, t)).join(', '),
                })}
              </span>
            ) : null}
          </span>
        </button>
      )}
      <CompMenu photoId={photo.id} comp={comp} name={name} onWrite={onWrite} />
    </div>
  );
}

/** The comp the layers are as, worked out behind what is under the hand. */
function useNow(photo: Photo): string | null {
  const still = useDeferredValue(photo);
  return useMemo(() => compNow(still), [still]);
}

/** The photo's layer comps: how its layers were, by name, seen on the photo under the mouse and brought back at a press. */
function CompsScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const { id: photoId, comps = NONE } = photo;
  const [writing, setWriting] = useState<{
    id: string;
    what: 'name' | 'comment';
  } | null>(null);
  const now = useNow(photo);
  const at = comps.findIndex(({ id }) => id === now);
  // What was looked at goes with the list.
  useEffect(() => () => lookAt(photoId, null), [photoId]);
  const step = (by: number) => {
    const next = at < 0 ? (by > 0 ? 0 : comps.length - 1) : at + by;
    const comp = comps[(next + comps.length) % comps.length];
    if (comp) showComp(photoId, comp);
  };
  return (
    <section aria-label={t('Layer comps')} className="grid grid-cols-1 gap-2">
      <div className="flex items-center gap-1">
        <BarChip
          onClick={() => {
            const id = newComp(photoId);
            if (id) setWriting({ id, what: 'name' });
          }}
          className="mr-auto bg-foreground/5 text-foreground"
        >
          <PlusIcon className="size-4" />
          {t('Keep as it is now')}
        </BarChip>
        {comps.length > 1 ? (
          <>
            <BarTile
              label={t('The one before')}
              icon={<ChevronUpIcon className="size-4" />}
              onClick={() => step(-1)}
              className="size-9 shrink-0 pointer-coarse:size-11"
            />
            <BarTile
              label={t('The next one')}
              icon={<ChevronDownIcon className="size-4" />}
              onClick={() => step(1)}
              className="size-9 shrink-0 pointer-coarse:size-11"
            />
          </>
        ) : null}
      </div>
      {comps.length ? (
        <>
          <OrderList
            centered
            label={t('Layer comps')}
            rows={comps.map((comp) => ({
              name: nameWords(comp.name, t),
              row: (
                <CompRow
                  key={comp.id}
                  photo={photo}
                  comp={comp}
                  now={comp.id === now}
                  writing={writing?.id === comp.id ? writing.what : null}
                  onWrite={(what) => setWriting(what && { id: comp.id, what })}
                />
              ),
            }))}
            onMove={(from, to) => putComp(photoId, comps[from].id, to)}
          />
          <BarChip
            onClick={() => exportComps(photoId, comps)}
            className="justify-self-start"
          >
            <DownloadIcon className="size-4" />
            {t('Export all…')}
          </BarChip>
        </>
      ) : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Keep how the layers are now, change them, and keep that too: each is a press away, and saved as a file of its own.',
          )}
        </p>
      )}
    </section>
  );
}

export const compsScreen: FeatureScreen = {
  id: 'layer-comps',
  Screen: CompsScreen,
};
