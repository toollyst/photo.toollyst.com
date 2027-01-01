'use client';

import {
  namedSnapshots,
  nameWords,
  type Snapshot,
  snapshotNow,
} from '@photo/doc';
import {
  askWorkVideo,
  clearHistory,
  cn,
  drawSnapshotPicture,
  historyOf,
  type Photo,
  photoSnapshots,
  putBackPhotoSnapshot,
  removePhotoSnapshot,
  renamePhotoSnapshot,
  restorePhotoSnapshot,
  takePhotoSnapshot,
  translate,
  usePhotoStore,
  useT,
  whenText,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Input } from '@photo/ui/components/input';
import { toast } from '@photo/ui/components/toast';
import { IconButton } from '@photo/ui-fields';
import {
  CameraIcon,
  EllipsisIcon,
  FilmIcon,
  ImageIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import { useColumn } from '../../../shared/model/column';
import { useMomentActions } from '../model/moment-actions';

const NONE: Snapshot[] = [];

/** Its small picture; a mark where there is none (a model would have to draw it). */
function Picture({ src, now }: { src?: string; now: boolean }) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-checkerboard',
        now && 'shadow-[0_0_0_1.5px_var(--brand)]',
      )}
    >
      {src ? (
        // biome-ignore lint/performance/noImgElement: a small picture kept with the photo, as a data URL
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <ImageIcon className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

/** The name as it is written: Enter or leaving it keeps it, Escape leaves it as it was. */
function NameInput({
  name,
  onDone,
}: {
  name: string;
  onDone: (name: string | null) => void;
}) {
  const t = useT();
  return (
    <Input
      autoFocus
      aria-label={t('Name of the snapshot')}
      defaultValue={name}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => onDone(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') onDone(null);
      }}
      className="h-8 w-36 rounded-md px-2 text-(length:--text-ui) pointer-coarse:h-9 pointer-coarse:text-base"
    />
  );
}

/** Takes one away; the notice brings it back. */
function remove(photoId: string, { id }: Snapshot) {
  const was = photoSnapshots(photoId);
  if (!removePhotoSnapshot(photoId, id)) return;
  toast.add({
    title: translate('Snapshot deleted'),
    actionProps: {
      children: translate('Bring back'),
      onClick: () => putBackPhotoSnapshot(photoId, was, id),
    },
  });
}

/** A snapshot: pressed, the photo is as it was then, one undo. */
function Chip({
  photoId,
  snapshot,
  now,
  naming,
  onNaming,
}: {
  photoId: string;
  snapshot: Snapshot;
  /** The photo is as it is there. */
  now: boolean;
  naming: boolean;
  onNaming: (id: string | null) => void;
}) {
  const t = useT();
  const name = nameWords(snapshot.name, t);
  const actions = useMomentActions(photoId, {
    kind: 'snapshot',
    id: snapshot.id,
  });
  const named = (next: string | null) => {
    onNaming(null);
    // The one the app gave, left as it is, stays in the reader's language.
    if (next?.trim() && next.trim() !== name) {
      renamePhotoSnapshot(photoId, snapshot.id, next);
    }
  };
  return (
    <li
      data-now={now || undefined}
      className="flex min-h-11 max-w-full shrink-0 items-center rounded-lg text-(length:--text-ui) text-muted-foreground hover:bg-accent data-now:bg-accent data-now:text-foreground"
    >
      {naming ? (
        <span className="flex items-center gap-2 px-1">
          <Picture src={snapshot.picture} now={now} />
          <NameInput name={name} onDone={named} />
        </span>
      ) : (
        <>
          <button
            type="button"
            aria-current={now || undefined}
            onClick={() => restorePhotoSnapshot(photoId, snapshot.id)}
            className="flex min-w-0 items-center gap-2 self-stretch rounded-lg ps-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Picture src={snapshot.picture} now={now} />
            <span className="min-w-0 py-0.5 leading-4 [overflow-wrap:anywhere]">
              {name}
              <span className="block text-2xs leading-3.5 whitespace-nowrap opacity-80">
                {now ? t('As it is now') : whenText(snapshot.at, t)}
              </span>
            </span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  label={t('More about {name}', { name })}
                  icon={<EllipsisIcon className="size-3.5" />}
                  className="size-7 shrink-0 rounded-md pointer-coarse:size-11"
                />
              }
            />
            <DropdownMenuContent
              align="end"
              className="w-max whitespace-nowrap"
            >
              {actions.map(({ label, Icon, run }) => (
                <DropdownMenuItem key={label} onClick={run}>
                  <Icon />
                  {label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onNaming(snapshot.id)}>
                <PencilIcon />
                {t('Rename')}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => remove(photoId, snapshot)}
              >
                <Trash2Icon />
                {t('Delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </li>
  );
}

/** What can be done with all of the history, beside the line of its snapshots. */
function HistoryMenu({ photoId }: { photoId: string }) {
  const t = useT();
  const isEmpty = usePhotoStore((s) => {
    const { undo, redo, left } = historyOf(s, photoId);
    return !undo.length && !redo.length && !left.length;
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            label={t('More about the history')}
            icon={<EllipsisIcon className="size-4" />}
            className="my-1 me-1 h-11 w-8 shrink-0 rounded-lg pointer-coarse:w-11"
          />
        }
      />
      <DropdownMenuContent align="end" className="w-max whitespace-nowrap">
        <DropdownMenuItem
          disabled={isEmpty}
          onClick={() => {
            // On a phone, out of the way of what is asked.
            useColumn.setState({ stack: false });
            askWorkVideo(photoId);
          }}
        >
          <FilmIcon />
          {t('Video of the work…')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isEmpty}
          onClick={() => clearHistory(photoId)}
        >
          <Trash2Icon />
          {t('Clear the history')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The snapshot the photo is as now, worked out behind what is under the hand. */
function useNow(photo: Photo, snapshots: Snapshot[]): string | null {
  const { steps, groups } = useDeferredValue(photo);
  return useMemo(
    () => snapshotNow({ steps, groups }, snapshots),
    [steps, groups, snapshots],
  );
}

/**
 * The photo's snapshots, the last taken first, in a line that scrolls
 * sideways: what the lines under it are about never moves for how many
 * there are.
 */
export function Snapshots({ photo }: { photo: Photo }) {
  const t = useT();
  const { id: photoId, snapshots = NONE } = photo;
  const calculating = usePhotoStore((s) => !!s.computing[photoId]);
  const [naming, setNaming] = useState<string | null>(null);
  const named = namedSnapshots(snapshots).reverse();
  const now = useNow(photo, snapshots);
  // Those with no picture yet are given one, where no model has to look.
  const bare = named.flatMap(({ id, picture }) => (picture ? [] : [id])).join();
  useEffect(() => {
    if (calculating || !bare) return;
    for (const id of bare.split(',')) void drawSnapshotPicture(photoId, id);
  }, [photoId, calculating, bare]);

  return (
    <div className="flex shrink-0 items-start">
      <div className="flex min-w-0 flex-1 items-start gap-1 overflow-x-auto p-1 scrollbar-none">
        <Button
          variant="ghost"
          onClick={() => setNaming(takePhotoSnapshot(photoId)?.id ?? null)}
          aria-label={t('Snapshot')}
          title={t('Take a snapshot')}
          className="sticky start-0 z-1 h-11 min-w-11 shrink-0 gap-1.5 rounded-lg bg-(--under) px-2 text-(length:--text-ui) font-normal"
        >
          <CameraIcon className="size-4" />
          <span className="@max-[17rem]/history:hidden">{t('Snapshot')}</span>
        </Button>
        <ol aria-label={t('Snapshots')} className="contents">
          {named.map((snapshot) => (
            <Chip
              key={snapshot.id}
              photoId={photoId}
              snapshot={snapshot}
              now={snapshot.id === now}
              naming={snapshot.id === naming}
              onNaming={setNaming}
            />
          ))}
        </ol>
      </div>
      <HistoryMenu photoId={photoId} />
    </div>
  );
}
