'use client';

import { type CountGroup, changeCountGroup, clearCounts } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import {
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  RulerIcon,
  SquareStackIcon,
  Trash2Icon,
} from 'lucide-react';
import { ColorPicks } from '../../../shared/ui/color/paint-colors';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { Says } from '../../../shared/ui/ways';
import {
  countPlaces,
  groupNow,
  levelAlong,
  newGroup,
  recordCounts,
  recordLine,
  useLineOn,
  useMeasure,
} from '../model/measure';
import { Least, LineSaid, RealLength, Records } from './records';

const usePhoto = (photoId: string) => usePhotoStore((s) => s.photos[photoId]);

/** The line there is: its numbers, kept, and the photo turned by it. */
export function MeasureOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhoto(photoId);
  const line = useLineOn(photoId);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      {line ? (
        <>
          <LineSaid photo={photo} />
          <div className="flex flex-wrap gap-1.5">
            <LineDoes photo={photo} />
          </div>
        </>
      ) : (
        <Says>
          {t(
            'Drag from one place of the photo to another: how long it is, and at what angle.',
          )}
        </Says>
      )}
      <RealLength photo={photo} />
      <Records photo={photo} />
    </div>
  );
}

function LineDoes({ photo }: { photo: Photo }) {
  const t = useT();
  const line = useLineOn(photo.id);
  return (
    <>
      <BarChip
        data-record="line"
        disabled={!line}
        onClick={() => line && recordLine(photo, line)}
      >
        <PlusIcon className="size-4" />
        {t('Record it')}
      </BarChip>
      <BarChip
        data-level
        disabled={!line}
        onClick={() => line && levelAlong(photo, line)}
      >
        <RulerIcon className="size-4" />
        {t('Make it level')}
      </BarChip>
    </>
  );
}

export function MeasureRow({ photoId }: { photoId: string }) {
  const photo = usePhoto(photoId);
  return photo ? <LineDoes photo={photo} /> : null;
}

/** The groups of marks: which one goes on, its color and name; and one for each place selected. */
export function CountOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhoto(photoId);
  const asked = useMeasure((s) => s.group);
  const least = useMeasure((s) => s.least);
  if (!photo) return null;
  const counts = photo.layout?.counts ?? [];
  const now = groupNow(photo, asked);
  const { edit } = usePhotoStore.getState();
  return (
    <div className="grid grid-cols-1 gap-3">
      {counts.length ? (
        <>
          <ul
            aria-label={t('Counted')}
            className="m-0 grid list-none grid-cols-1 gap-0.5 p-0"
          >
            {counts.map((group) => (
              <GroupRow
                key={group.id}
                photo={photo}
                group={group}
                on={group.id === now?.id}
              />
            ))}
          </ul>
          {now ? (
            <div className="grid grid-cols-1 gap-2">
              <NameField
                label={t('Name')}
                value={nameOf(now, t)}
                onChange={(name) =>
                  edit(photoId, (at) => changeCountGroup(at, now.id, { name }))
                }
              />
              <div className="flex items-center">
                <ColorPicks
                  photoId={photoId}
                  label={t('Color of the marks')}
                  color={now.color}
                  onPick={(color) =>
                    edit(photoId, (at) =>
                      changeCountGroup(at, now.id, { color }),
                    )
                  }
                />
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <Says>
          {t(
            'Press each thing to count it. Drag a mark to move it, and press one with ⌥ to take it away.',
          )}
        </Says>
      )}
      <div className="flex flex-wrap gap-1.5">
        <BarChip onClick={() => newGroup(photoId)}>
          <PlusIcon className="size-4" />
          {t('New group')}
        </BarChip>
        <BarChip
          disabled={!now?.points.length}
          onClick={() => now && edit(photoId, (at) => clearCounts(at, now.id))}
        >
          {t('Clear')}
        </BarChip>
        <BarChip
          data-record="count"
          disabled={!counts.some(({ points }) => points.length)}
          onClick={() => recordCounts(photoId)}
        >
          {t('Record it')}
        </BarChip>
      </div>
      <section
        aria-label={t('Count what is selected')}
        className="grid grid-cols-1 gap-1.5"
      >
        <BarChip
          data-count-places
          disabled={!photo.area}
          onClick={() => void countPlaces(photoId)}
          className="justify-self-start"
        >
          <SquareStackIcon className="size-4" />
          {t('Count each place selected')}
        </BarChip>
        {photo.area ? (
          <Least least={least} />
        ) : (
          <Says>
            {t(
              'Select things alike, by color for one, and each place they are in is counted at once.',
            )}
          </Says>
        )}
      </section>
      <Records photo={photo} />
    </div>
  );
}

/** A group named for its number in the person's words; one they named as it is. */
function nameOf({ name }: CountGroup, t: ReturnType<typeof useT>) {
  const [, number] = /^Count Group (\d+)$/.exec(name) ?? [];
  return number ? t('Group {number}', { number }) : name;
}

function GroupRow({
  photo,
  group,
  on,
}: {
  photo: Photo;
  group: CountGroup;
  on: boolean;
}) {
  const t = useT();
  const { edit } = usePhotoStore.getState();
  const name = nameOf(group, t);
  const change = (next: Parameters<typeof changeCountGroup>[2]) =>
    edit(photo.id, (now) => changeCountGroup(now, group.id, next));
  return (
    <li
      className="flex items-center gap-1"
      data-count-group={group.points.length}
    >
      <button
        type="button"
        aria-pressed={on}
        onClick={() => useMeasure.setState({ group: group.id })}
        className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-(length:--text-ui) outline-none focus-visible:ring-3 focus-visible:ring-ring/30 aria-pressed:bg-accent pointer-coarse:min-h-11"
      >
        <span
          aria-hidden="true"
          className="size-3 shrink-0 rounded-full"
          style={{ background: group.color }}
        />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        <span className="font-mono text-2xs tabular-nums">
          {group.points.length}
        </span>
      </button>
      <IconButton
        label={
          group.visible
            ? t('Hide {name}', { name })
            : t('Show {name}', { name })
        }
        onClick={() => change({ visible: !group.visible })}
        icon={
          group.visible ? (
            <EyeIcon className="size-3.5" />
          ) : (
            <EyeOffIcon className="size-3.5" />
          )
        }
        className="size-7 pointer-coarse:size-11"
      />
      <IconButton
        label={t('Remove {name}', { name })}
        onClick={() => change({ remove: true })}
        icon={<Trash2Icon className="size-3.5" />}
        className="size-7 pointer-coarse:size-11"
      />
    </li>
  );
}

export function CountRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhoto(photoId);
  if (!photo) return null;
  const now = groupNow(photo, useMeasure.getState().group);
  return (
    <>
      <span className="font-mono text-xs whitespace-nowrap tabular-nums">
        {now ? `${nameOf(now, t)} · ${now.points.length}` : ''}
      </span>
      <BarTile
        label={t('New group')}
        onClick={() => newGroup(photoId)}
        icon={<PlusIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
      <BarTile
        label={t('Count each place selected')}
        disabled={!photo.area}
        onClick={() => void countPlaces(photoId)}
        icon={<SquareStackIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
