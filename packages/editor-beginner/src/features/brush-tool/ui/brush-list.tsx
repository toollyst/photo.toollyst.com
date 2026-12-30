'use client';

import { brushesOf } from '@photo/doc';
import {
  ownBrush,
  pickBrushFiles,
  readOwnBrushes,
  useOwnBrushes,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { BRUSH_GROUPS, OUR_BRUSHES } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { ChevronLeftIcon, FolderOpenIcon, StampIcon } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
} from 'react';

import { selectedIn } from '../../../shared/lib/selected-in';
import { BarTile } from '../../../shared/ui/glass';
import {
  type BrushKey,
  keyOf,
  takeOurs,
  takeOwn,
  takePhotos,
  useBrushInHand,
} from '../model/brush';
import { brushOfPhoto } from '../model/keep';
import { type BrushOfTile, BrushTile } from './brush-tile';

const NO_FILES = {};

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The arrows go from tile to tile, through the groups: across in their order, up and down to the nearest. */
function onArrow(event: ReactKeyboardEvent<HTMLElement>) {
  const way = ARROWS[event.key];
  const from = (event.target as Element).closest<HTMLElement>('[data-brush]');
  if (!way || !from || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  event.stopPropagation();
  const tiles = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[data-brush]'),
  ];
  const at = tiles.indexOf(from);
  if (way[0]) {
    tiles[at + way[0]]?.focus();
    return;
  }
  const here = from.getBoundingClientRect();
  // The nearest row that way, and in it the nearest across.
  const past = tiles
    .map((tile) => ({ tile, box: tile.getBoundingClientRect() }))
    .filter(({ box }) => (box.top - here.top) * way[1] > 1);
  const row = Math.min(...past.map(({ box }) => Math.abs(box.top - here.top)));
  past
    .filter(({ box }) => Math.abs(box.top - here.top) < row + 1)
    .sort(
      (a, b) =>
        Math.abs(a.box.left - here.left) - Math.abs(b.box.left - here.left),
    )[0]
    ?.tile.focus();
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="grid grid-cols-1 gap-1.5">
      <h4 className="m-0 text-xs font-medium whitespace-nowrap text-muted-foreground">
        {name}
      </h4>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-1.5">
        {children}
      </div>
    </section>
  );
}

/** Every brush there is: the person's own, the photo's, and ours. */
export function BrushList({
  photoId,
  onBack,
}: {
  photoId: string;
  onBack: () => void;
}) {
  const t = useT();
  const key = useBrushInHand((s) => s.key);
  const own = useOwnBrushes((s) => s.brushes);
  const library = usePhotoStore((s) => s.photos[photoId]?.library);
  const photos = brushesOf({ library });
  useEffect(() => {
    void readOwnBrushes().catch((error) => console.warn(error));
  }, []);

  /** What a new one would be made of: what is selected, or the layer. */
  const area = usePhotoStore((s) => !!s.photos[photoId]?.area);
  const layer = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const [id] = photo ? selectedIn(photo) : [];
    return id && photo?.selection.kind !== 'source' ? id : undefined;
  });
  const madeOf = area ? null : layer;

  const all: readonly BrushKey[] = [
    ...(own ?? []).map(({ id }) => keyOf('own', id)),
    ...photos.map(({ id }) => keyOf('photo', id)),
    ...OUR_BRUSHES.map(({ id }) => keyOf('ours', id)),
  ];
  const first = all.includes(key) ? key : all[0];

  const tile = (of: BrushKey, brush: BrushOfTile, take: () => unknown) => (
    <BrushTile
      key={of}
      brush={{ ...brush, id: of }}
      pressed={key === of}
      first={of === first}
      onPick={() => {
        void Promise.resolve(take()).catch((error) => console.warn(error));
      }}
    />
  );
  return (
    <section
      aria-label={t('Brushes')}
      onKeyDown={onArrow}
      className="grid grid-cols-1 gap-3"
      data-brush-list
    >
      <div className="flex items-center gap-1.5">
        <BarTile
          label={t('Back to the brush')}
          icon={<ChevronLeftIcon className="size-4" />}
          onClick={onBack}
          className="-ml-1.5 shrink-0 pointer-coarse:size-11"
        />
        <h4 className="m-0 text-(length:--text-ui) font-medium whitespace-nowrap">
          {t('Brushes')}
        </h4>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button
          variant="outline"
          onClick={() => void pickBrushFiles()}
          className="h-9 gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
        >
          <FolderOpenIcon className="size-4 text-muted-foreground" />
          {t('Brush file (.abr)…')}
        </Button>
        {madeOf === undefined ? null : (
          <Button
            variant="outline"
            onClick={() =>
              void brushOfPhoto(photoId, t('My brush'), madeOf ?? undefined)
            }
            className="h-9 gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
          >
            <StampIcon className="size-4 text-muted-foreground" />
            {madeOf ? t('Brush of this layer') : t('Brush of the selection')}
          </Button>
        )}
      </div>
      {own?.length ? (
        <Group name={t('Your brushes')}>
          {own.map(({ id, name }) =>
            tile(keyOf('own', id), { id, name, load: () => ownBrush(id) }, () =>
              takeOwn(photoId, id),
            ),
          )}
        </Group>
      ) : null}
      {photos.length ? (
        <Group name={t('In this photo')}>
          {photos.map(({ id, name, style }) =>
            tile(
              keyOf('photo', id),
              {
                id,
                name,
                load: async () => ({ brush: style, files: NO_FILES }),
              },
              () => takePhotos(photoId, id),
            ),
          )}
        </Group>
      ) : null}
      {BRUSH_GROUPS.map((group) => (
        <Group key={group.id} name={t(group.name, undefined, 'brush')}>
          {OUR_BRUSHES.filter((each) => each.group === group.id).map((each) =>
            tile(
              keyOf('ours', each.id),
              {
                id: each.id,
                name: t(each.name, undefined, 'brush'),
                load: async () => ({ brush: each.brush, files: NO_FILES }),
              },
              () => takeOurs(photoId, each),
            ),
          )}
        </Group>
      ))}
    </section>
  );
}
