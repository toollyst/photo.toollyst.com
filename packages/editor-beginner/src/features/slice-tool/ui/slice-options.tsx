'use client';

import {
  artworkFor,
  type Slice,
  type SliceFile,
  sliceScalesOf,
  slicesOf,
} from '@photo/doc';
import {
  cn,
  type Photo,
  SlicesExport,
  useLiveForm,
  usePhotoStore,
  usePicked,
  useT,
} from '@photo/editor';
import { MAX_CANVAS, type Rect } from '@photo/engine';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ChevronRightIcon,
  CopyIcon,
  LayersIcon,
  Trash2Icon,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { useStill } from '../../../shared/lib/use/use-still';
import { selectedLayers } from '../../../shared/model/layer-actions';
import {
  makeAssets,
  pickSlices,
  usePickedSlices,
} from '../../../shared/model/tools/slice-picks';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { NameField } from '../../../shared/ui/name-field';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { SwitchLine } from '../../../shared/ui/switch-line';
import { Says } from '../../../shared/ui/ways';
import { useAssetPicture, useSliceFiles } from '../lib/use-slice-files';
import {
  cutByGuides,
  divided,
  dropSlices,
  duplicateSlices,
  nudgeSlices,
  setScales,
  setSlice,
} from '../model/slices';
import { Scales } from './scales';

const TILE = 'size-9 pointer-coarse:size-11';

function Folded({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="-ml-1.5 flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11">
        <ChevronRightIcon
          className={cn(
            'size-3.5 transition-transform motion-reduce:transition-none',
            open && 'rotate-90',
          )}
        />
        {name}
      </CollapsibleTrigger>
      <CollapsibleContent className="grid grid-cols-1 gap-1.5 pt-1">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** What is done with those in hand. */
function Doing({ photo, picked }: { photo: Photo; picked: readonly string[] }) {
  const t = useT();
  const boxes = slicesOf(photo).some(
    ({ id, box }) => box && picked.includes(id),
  );
  return (
    <>
      <BarTile
        label={t('Duplicate')}
        disabled={!boxes}
        onClick={() => duplicateSlices(photo, picked)}
        icon={<CopyIcon className="size-4" />}
        className={TILE}
      />
      <BarTile
        label={t('Remove')}
        disabled={!picked.length}
        onClick={() => dropSlices(photo.id, picked)}
        icon={<Trash2Icon className="size-4" />}
        className={TILE}
      />
    </>
  );
}

/** Layers made files of their own: those selected, or one picked by its name. */
function ToAsset({
  photo,
  selected,
}: {
  photo: Photo;
  selected: readonly string[];
}) {
  const t = useT();
  const said = (
    <>
      <LayersIcon className="size-4" />
      {t('A layer on its own')}
    </>
  );
  if (selected.length) {
    return (
      <BarChip data-slice-asset onClick={() => makeAssets(photo.id, selected)}>
        {said}
      </BarChip>
    );
  }
  const layers = artworkFor(photo, null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<BarChip data-slice-asset disabled={!layers.length} />}
      >
        {said}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56">
        {layers.map(({ id, name }) => (
          <DropdownMenuItem
            key={id}
            onClick={() => makeAssets(photo.id, [id])}
            className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
          >
            {t(name)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** In how many columns and rows: seen as they are set, one undo. */
function Counts({ photo, within }: { photo: Photo; within: string | null }) {
  const t = useT();
  const lay = useLiveForm(photo, 'Divide slice');
  const [set, setSet] = useState({ columns: 1, rows: 1 });
  const count = (key: 'columns' | 'rows', name: string) => (
    <NamedLine name={name}>
      <SettledNumber
        label={name}
        mark=""
        value={set[key]}
        min={1}
        max={200}
        onChange={(to) => {
          const next = { ...set, [key]: Math.round(to) };
          setSet(next);
          lay(divided(photo, within, next.columns, next.rows));
        }}
        className="w-24"
      />
    </NamedLine>
  );
  return (
    <>
      {count('columns', t('Columns'))}
      {count('rows', t('Rows'))}
    </>
  );
}

/** The photo, or the slice in hand, cut in columns and rows. */
function Divide({ photo, target }: { photo: Photo; target: Slice | null }) {
  const t = useT();
  /** The one that is cut: it is gone once it is. */
  const [within, setWithin] = useState(target?.id ?? null);
  // Another in hand is the next to be cut.
  const [last, setLast] = useState(within);
  if (target && target.id !== last) {
    setLast(target.id);
    setWithin(target.id);
  }
  return (
    <>
      <div
        role="toolbar"
        aria-label={t('What is divided')}
        className="flex flex-wrap gap-0.5"
      >
        <BarChip
          pressed={!within}
          onClick={() => setWithin(null)}
          className="px-2"
        >
          {t('All of it')}
        </BarChip>
        <BarChip
          pressed={!!within}
          disabled={!target && !within}
          onClick={() => target && setWithin(target.id)}
          className="px-2"
        >
          {t('The one picked')}
        </BarChip>
      </div>
      {/* Each that is cut begins at one of each, and is an undo of its own. */}
      <Counts key={within ?? 'photo'} photo={photo} within={within} />
    </>
  );
}

/** A slice's picture: its part of the photo, or its layer alone. */
function Picture({ photo, slice }: { photo: Photo; slice: Slice }) {
  const url = useAssetPicture(photo, slice.id, 72);
  return (
    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-checker">
      {url ? (
        // biome-ignore lint/performance/noImgElement: a picture made here, by its blob
        <img
          src={url}
          alt=""
          draggable={false}
          className="max-h-full max-w-full"
        />
      ) : null}
    </span>
  );
}

/** One slice of the list: pressed it is in hand, with ⇧ or ⌘ too; twice, it is named. */
function Row({
  photo,
  slice,
  number,
  box,
  picked,
}: {
  photo: Photo;
  slice: Slice;
  number: number;
  box: Rect | undefined;
  picked: readonly string[];
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  const { id, name, of } = slice;
  if (naming) {
    return (
      <li className="flex min-h-11 items-center py-0.5">
        <NameField
          label={t('Name')}
          value={name}
          onChange={(next) => setSlice(photo.id, id, { name: next })}
          onDone={() => setNaming(false)}
        />
      </li>
    );
  }
  const on = picked.includes(id);
  return (
    <li>
      <button
        type="button"
        data-slice-row={number}
        aria-pressed={on}
        title={t('Press twice to name it')}
        onClick={(event) => {
          const several = event.shiftKey || event.metaKey || event.ctrlKey;
          const others = picked.filter((each) => each !== id);
          pickSlices(
            photo.id,
            several ? (on ? others : [...picked, id]) : [id],
          );
        }}
        onDoubleClick={() => setNaming(true)}
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-left text-(length:--text-ui) outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-brand/12"
      >
        {slice.alone ? (
          <Picture photo={photo} slice={slice} />
        ) : (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs tabular-nums">
            {number}
          </span>
        )}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        <span className="font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
          {box
            ? `${Math.round(box.width)} × ${Math.round(box.height)}`
            : of
              ? t('Draws nothing')
              : ''}
        </span>
      </button>
    </li>
  );
}

/** Where the one in hand is and how large; how large a layer's file is. */
function Numbers({
  photo,
  slice,
  shown,
}: {
  photo: Photo;
  slice: Slice;
  shown: Rect | undefined;
}) {
  const t = useT();
  const frame = useFrame(photo.id);
  const { id, box, alone, room } = slice;
  if (box) {
    const at = (key: 'x' | 'y' | 'width' | 'height', px: number) =>
      key === 'x' || key === 'y'
        ? nudgeSlices(photo.id, [id], {
            x: key === 'x' ? px - box.x : 0,
            y: key === 'y' ? px - box.y : 0,
          })
        : setSlice(photo.id, id, { box: { ...box, [key]: px } });
    return (
      <div className="grid grid-cols-4 gap-1.5 pointer-coarse:grid-cols-2">
        {(
          [
            ['x', 'X', t('Across', undefined, 'place')],
            ['y', 'Y', t('Down', undefined, 'place')],
            ['width', 'W', t('Width', undefined, 'place')],
            ['height', 'H', t('Height', undefined, 'place')],
          ] as const
        ).map(([key, mark, label]) => (
          <LengthNumber
            key={key}
            photo={photo}
            frame={frame}
            axis={key === 'x' || key === 'width' ? 'x' : 'y'}
            place={key === 'x' || key === 'y'}
            label={label}
            mark={mark}
            value={box[key]}
            min={key === 'x' || key === 'y' ? -MAX_CANVAS : 1}
            max={MAX_CANVAS}
            onChange={(px) => at(key, px)}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-1">
      <SwitchLine
        name={t('Its layer alone, on clear')}
        checked={!!alone}
        onChange={(next) => setSlice(photo.id, id, { alone: next })}
      />
      {alone ? (
        <SwitchLine
          name={t('Just this large')}
          checked={!!room}
          onChange={(next) => {
            const side = Math.max(1, shown?.width ?? 24, shown?.height ?? 24);
            setSlice(photo.id, id, {
              room: next ? { width: side, height: side } : null,
            });
          }}
        />
      ) : null}
      {alone && room ? (
        <div className="grid grid-cols-2 gap-1.5" data-slice-room>
          {(['width', 'height'] as const).map((key) => (
            <SettledNumber
              key={key}
              label={
                key === 'width'
                  ? t('Width', undefined, 'place')
                  : t('Height', undefined, 'place')
              }
              mark={key === 'width' ? 'W' : 'H'}
              value={room[key]}
              min={1}
              max={MAX_CANVAS}
              onChange={(px) =>
                setSlice(photo.id, id, {
                  room: { ...room, [key]: Math.round(px) },
                })
              }
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The files there will be, by name, before any is made. */
const Files = ({ files }: { files: readonly SliceFile[] }) => (
  <ul
    data-slice-files={files.length}
    className="m-0 grid max-h-48 list-none grid-cols-1 gap-1 overflow-y-auto p-0 text-xs scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
  >
    {files.map(({ name, width, height }) => (
      <li key={name} className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        <span className="font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
          {width} × {height}
        </span>
      </li>
    ))}
  </ul>
);

/** The slices and assets: made, named, sized, and saved. */
export function SliceOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Still photo={photo} /> : null;
}

/** As it was until a drag on the photo ends: a hundred rows don't follow the hand. */
const Still = ({ photo }: { photo: Photo }) => (
  <Options photo={useStill(photo)} />
);

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const slices = slicesOf(photo);
  const picked = usePickedSlices(photo);
  const { files, boxes } = useSliceFiles(photo);
  const several = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const layers = selectedLayers(photo, several?.length ? several : null);
  const mine = slices.filter(({ id }) => picked.includes(id));
  const one = mine.length === 1 ? mine[0] : null;
  const own = mine.length > 0 && mine.every(({ scales }) => scales);
  const saved = picked.length
    ? files.filter(({ slice }) => picked.includes(slice.id))
    : files;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap gap-1.5">
        <ToAsset photo={photo} selected={layers} />
        <BarChip data-slice-guides onClick={() => cutByGuides(photo)}>
          {t('Along the guides')}
        </BarChip>
      </div>
      <Folded name={t('Divide in columns and rows')}>
        <Divide photo={photo} target={one?.box ? one : null} />
      </Folded>
      {slices.length ? (
        <>
          <ul
            aria-label={t('Slices')}
            className="m-0 grid max-h-72 list-none grid-cols-1 overflow-y-auto p-0 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
          >
            {slices.map((slice, i) => (
              <Row
                key={slice.id}
                photo={photo}
                slice={slice}
                number={i + 1}
                box={boxes.get(slice.id)}
                picked={picked}
              />
            ))}
          </ul>
          <div
            role="toolbar"
            aria-label={t('Those picked')}
            className="flex flex-wrap gap-1"
          >
            <Doing photo={photo} picked={picked} />
          </div>
          {one ? (
            <Numbers photo={photo} slice={one} shown={boxes.get(one.id)} />
          ) : null}
          <section
            aria-label={t('Sizes and format')}
            className="grid grid-cols-1 gap-1.5"
          >
            {mine.length ? (
              <SwitchLine
                name={t('Sizes of its own')}
                checked={own}
                onChange={(next) =>
                  setScales(
                    photo.id,
                    next ? sliceScalesOf(photo, mine[0]) : null,
                    picked,
                  )
                }
              />
            ) : null}
            <Scales
              scales={sliceScalesOf(photo, own ? mine[0] : undefined)}
              onChange={(next) =>
                setScales(photo.id, next, own ? picked : null)
              }
            />
          </section>
          <Folded name={t('The files there will be')}>
            <Files files={saved} />
          </Folded>
          <SlicesExport
            photoId={photo.id}
            which={picked.length ? picked : undefined}
            names={saved.map(({ name }) => name)}
          />
        </>
      ) : (
        <Says>
          {t(
            'Drag on the photo to draw a slice. Each is saved as a file of its own, and side by side they are the photo again.',
          )}
        </Says>
      )}
    </div>
  );
}

/** The same in a phone's row. */
export function SliceRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  return <Bar photo={photo} words={t('Slices')} />;
}

function Bar({ photo, words }: { photo: Photo; words: string }) {
  const picked = usePickedSlices(photo);
  return (
    <>
      <span className="text-xs whitespace-nowrap tabular-nums">
        {words} {slicesOf(photo).length}
      </span>
      <Doing photo={photo} picked={picked} />
    </>
  );
}
