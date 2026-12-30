'use client';

import {
  CANVAS_PRESETS,
  cn,
  type Photo,
  useLiveForm,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { type Artboard, MAX_ARTBOARDS, MAX_CANVAS } from '@photo/engine';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { Switch } from '@photo/ui/components/switch';
import {
  ChevronRightIcon,
  CopyIcon,
  PlusIcon,
  RectangleHorizontalIcon,
  ShrinkIcon,
  Trash2Icon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useFrame } from '../../../shared/lib/use-frame';
import { useStill } from '../../../shared/lib/use-still';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { NameField } from '../../../shared/ui/name-field';
import { OrderList } from '../../../shared/ui/order-list';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import {
  boardsOf,
  dropArtboards,
  duplicateArtboards,
  fitToArt,
  laidOut,
  nameArtboard,
  nudgeArtboards,
  pickArtboards,
  putArtboard,
  reorderArtboard,
  resizeArtboards,
  turnArtboards,
  useArtboards,
  usePickedArtboards,
} from '../model/artboards';

const TILE = 'size-9 pointer-coarse:size-11';

/** What is done with those in hand, in the column and in a phone's row. */
function Doing({
  photo,
  picked,
  brief = false,
}: {
  photo: Photo;
  picked: readonly number[];
  /** Only those of a phone's row. */
  brief?: boolean;
}) {
  const t = useT();
  const none = !picked.length;
  return (
    <>
      <BarTile
        label={t('Duplicate')}
        disabled={none}
        onClick={() => duplicateArtboards(photo.id, picked)}
        icon={<CopyIcon className="size-4" />}
        className={TILE}
      />
      <BarTile
        label={t('Turn on its side')}
        disabled={none}
        onClick={() => turnArtboards(photo.id, picked)}
        icon={<RectangleHorizontalIcon className="size-4" />}
        className={TILE}
      />
      {brief ? null : (
        <BarTile
          label={t('Fit to what is on it')}
          disabled={picked.length !== 1}
          onClick={() => fitToArt(photo.id, picked[0])}
          icon={<ShrinkIcon className="size-4" />}
          className={TILE}
        />
      )}
      <BarTile
        label={t('Remove')}
        disabled={none}
        onClick={() => dropArtboards(photo.id, picked)}
        icon={<Trash2Icon className="size-4" />}
        className={TILE}
      />
    </>
  );
}

/** One page of the list: pressed it is in hand, with ⇧ or ⌘ too; twice, it is named. */
function Row({
  photo,
  board,
  at,
  picked,
}: {
  photo: Photo;
  board: Artboard;
  at: number;
  picked: readonly number[];
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  if (naming) {
    return (
      <div className="flex min-h-9 items-center py-0.5 pr-1 pointer-coarse:min-h-11">
        <NameField
          label={t('Name')}
          value={board.name}
          onChange={(name) => nameArtboard(photo.id, at, name)}
          onDone={() => setNaming(false)}
        />
      </div>
    );
  }
  const on = picked.includes(at);
  return (
    <button
      type="button"
      data-artboard-row={at}
      aria-pressed={on}
      title={t('Press twice to name it')}
      onClick={(event) => {
        const several = event.shiftKey || event.metaKey || event.ctrlKey;
        const others = picked.filter((i) => i !== at);
        pickArtboards(
          photo.id,
          several ? (on ? others : [...picked, at]) : [at],
        );
      }}
      onDoubleClick={() => setNaming(true)}
      className="flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-left text-(length:--text-ui) outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-brand/12 pointer-coarse:min-h-11"
    >
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {board.name}
      </span>
      <span className="font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
        {board.width} × {board.height}
      </span>
    </button>
  );
}

const same = (all: readonly number[]) =>
  all.every((n) => n === all[0]) ? all[0] : null;

/** Where those in hand are and how large, each to be typed; and the sizes ready. */
function Numbers({
  photo,
  picked,
}: {
  photo: Photo;
  picked: readonly number[];
}) {
  const t = useT();
  const frame = useFrame(photo.id);
  const all = boardsOf(photo);
  const boards = picked.map((i) => all[i]);
  const left = Math.min(...boards.map(({ x }) => x));
  const top = Math.min(...boards.map(({ y }) => y));
  const width = same(boards.map((board) => board.width));
  const height = same(boards.map((board) => board.height));
  const preset = CANVAS_PRESETS.find(
    (each) => each.width === width && each.height === height,
  );
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <div className="grid grid-cols-4 gap-1.5 pointer-coarse:grid-cols-2">
        <LengthNumber
          photo={photo}
          frame={frame}
          axis="x"
          place
          label={t('Across', undefined, 'place')}
          mark="X"
          value={left}
          min={-MAX_CANVAS}
          max={MAX_CANVAS}
          onChange={(x) =>
            nudgeArtboards(photo.id, picked, { x: x - left, y: 0 })
          }
        />
        <LengthNumber
          photo={photo}
          frame={frame}
          axis="y"
          place
          label={t('Down', undefined, 'place')}
          mark="Y"
          value={top}
          min={-MAX_CANVAS}
          max={MAX_CANVAS}
          onChange={(y) =>
            nudgeArtboards(photo.id, picked, { x: 0, y: y - top })
          }
        />
        <LengthNumber
          photo={photo}
          frame={frame}
          axis="x"
          label={t('Width', undefined, 'place')}
          mark="W"
          value={width}
          open
          min={1}
          max={MAX_CANVAS}
          onChange={(next) =>
            resizeArtboards(photo.id, picked, { width: Math.round(next) })
          }
        />
        <LengthNumber
          photo={photo}
          frame={frame}
          axis="y"
          label={t('Height', undefined, 'place')}
          mark="H"
          value={height}
          open
          min={1}
          max={MAX_CANVAS}
          onChange={(next) =>
            resizeArtboards(photo.id, picked, { height: Math.round(next) })
          }
        />
      </div>
      <Select
        items={[
          { value: OWN, label: t('Its own size') },
          ...CANVAS_PRESETS.map(({ id, label }) => ({
            value: id,
            label: t(label, undefined, 'canvas-size'),
          })),
        ]}
        value={preset?.id ?? OWN}
        onValueChange={(id) => {
          const next = CANVAS_PRESETS.find((each) => each.id === id);
          if (next) {
            resizeArtboards(photo.id, picked, {
              width: next.width,
              height: next.height,
            });
          }
        }}
      >
        <SelectTrigger
          aria-label={t('Size')}
          className="h-8! w-full min-w-0 pointer-coarse:h-11!"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={OWN}>{t('Its own size')}</SelectItem>
          {CANVAS_PRESETS.map(({ id, label, ...size }) => (
            <SelectItem key={id} value={id}>
              <span className="flex-1">
                {t(label, undefined, 'canvas-size')}
              </span>
              <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                {size.width} × {size.height}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
const OWN = 'own';

/** All of them in rows, seen as it is set. */
function LaidOut({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const { length } = boardsOf(photo);
  const [open, setOpen] = useState(false);
  const [set, setSet] = useState({
    columns: Math.ceil(Math.sqrt(length)),
    gap: 100,
  });
  const lay = useLiveForm(photo, 'Lay out artboards');
  const change = (part: Partial<typeof set>) => {
    const next = { ...set, ...part };
    setSet(next);
    lay(laidOut(photo, Math.min(length, next.columns), next.gap));
  };
  const columns = Math.min(length, set.columns);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="-ml-1.5 flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11">
        <ChevronRightIcon
          className={cn(
            'size-3.5 transition-transform motion-reduce:transition-none',
            open && 'rotate-90',
          )}
        />
        {t('Lay out in rows')}
      </CollapsibleTrigger>
      <CollapsibleContent className="grid grid-cols-1 gap-1.5 pt-1">
        <ValueLine
          id={`${id}-columns`}
          name={t('Columns')}
          value={columns}
          least={1}
          most={length}
          toSlider={(at) => (at - 1) / Math.max(1, length - 1)}
          fromSlider={(at) => Math.round(1 + at * (length - 1))}
          onChange={(next) => change({ columns: next })}
        />
        <ValueLine
          id={`${id}-gap`}
          name={t('Space between')}
          unit="px"
          value={set.gap}
          least={0}
          most={MOST_GAP * 4}
          toSlider={(at) => at / MOST_GAP}
          fromSlider={(at) => Math.round(at * MOST_GAP)}
          onChange={(gap) => change({ gap })}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
const MOST_GAP = 400;

/** The pages in their order, and what is done with those in hand. */
export function ArtboardOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Still photo={photo} /> : null;
}

/** As it was until a drag on the photo ends: fifty rows don't follow the hand. */
const Still = ({ photo }: { photo: Photo }) => (
  <Options photo={useStill(photo)} />
);

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const boards = boardsOf(photo);
  const picked = usePickedArtboards(photo);
  const art = useArtboards((s) => s.art);
  return (
    <div className="grid grid-cols-1 gap-3">
      <BarChip
        data-artboard-new
        disabled={boards.length >= MAX_ARTBOARDS}
        onClick={() => putArtboard(photo.id)}
        className="justify-self-start"
      >
        <PlusIcon className="size-4" />
        {t('New artboard')}
      </BarChip>
      {boards.length ? (
        <>
          {/* So many at once, the rest a scroll away. */}
          <div className="max-h-72 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
            <OrderList
              label={t('Artboards')}
              rows={boards.map((board, i) => ({
                name: board.name,
                row: <Row photo={photo} board={board} at={i} picked={picked} />,
              }))}
              onMove={(from, to) => reorderArtboard(photo.id, from, to)}
            />
          </div>
          {picked.length ? <Numbers photo={photo} picked={picked} /> : null}
          <div
            role="toolbar"
            aria-label={t('Those picked')}
            className="flex flex-wrap gap-1"
          >
            <Doing photo={photo} picked={picked} />
          </div>
          <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
            <label
              htmlFor={`${id}-art`}
              className="text-(length:--text-ui) whitespace-nowrap"
            >
              {t('What is on it goes along')}
            </label>
            <Switch
              id={`${id}-art`}
              checked={art}
              onCheckedChange={(next) => useArtboards.setState({ art: next })}
            />
          </div>
          {boards.length > 1 ? <LaidOut photo={photo} /> : null}
        </>
      ) : (
        <Says>
          {t(
            'Drag on the photo to draw an artboard, or press + to add one beside it. Each is saved as a file of its own.',
          )}
        </Says>
      )}
    </div>
  );
}

/** The same in a phone's row. */
export function ArtboardRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const picked = useArtboards((s) => s.picked);
  if (!photo) return null;
  return (
    <>
      <BarTile
        label={t('New artboard')}
        onClick={() => putArtboard(photoId)}
        icon={<PlusIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
      <Doing photo={photo} picked={picked} brief />
    </>
  );
}
