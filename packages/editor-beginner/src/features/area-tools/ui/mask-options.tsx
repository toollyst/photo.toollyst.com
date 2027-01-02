'use client';

import { type MaskRow, maskStays } from '@photo/doc';
import {
  addSelectionToMask,
  BRUSH_KEYS,
  changeFoundRow,
  changeMaskRow,
  cn,
  featherMask,
  findRowAgain,
  invertMask,
  layerFrame,
  lookInOf,
  MASK_TOOL,
  maskToSelection,
  msg,
  type Photo,
  type RowAt,
  removeMask,
  removeMaskRow,
  setMaskHold,
  switchMask,
  thinMask,
  tieMask,
  toolOf,
  useFinding,
  useKeyLabels,
  useMaskHeld,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  type AreaOp,
  PERSON_PARTS,
  type PersonPart,
  type Size,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { NumberInput } from '@photo/ui-fields';
import {
  BlendIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  ContrastIcon,
  EyeIcon,
  EyeOffIcon,
  LinkIcon,
  type LucideIcon,
  PlusIcon,
  RefreshCwIcon,
  ScalingIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SquareDashedIcon,
  SquareIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  SquareUserIcon,
  Trash2Icon,
  UnlinkIcon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { PART_NAMES } from '../../../shared/lib/person-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { keysOf } from '../../../shared/lib/stage/drag-on-stage';
import { openOptions } from '../../../shared/model/column';
import {
  COVER_COLORS,
  COVER_FILL,
  COVER_NAMES,
  OVERLAY_KEYS,
  STRENGTH,
  setCover,
  useCover,
} from '../../../shared/model/stage/mask-cover';
import {
  brushFromSlider,
  brushToSlider,
  PX_BRUSH,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/tools/px-brush';
import { pressName } from '../../../shared/model/value-press';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LikeOptions } from '../../../shared/ui/like-options';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import { useMaskCover } from '../lib/use-mask-cover';
import { fromPlace, reachOf, toPlace } from '../model/edge-values';
import { pressFind } from '../model/find';
import { rowIcon, rowName, rowThing } from '../model/mask-names';
import {
  addGradient,
  hasBrush,
  maskState,
  pickRow,
  refineHeld,
  strokeHides,
  takeBrush,
  toggleAlone,
  toggleCover,
  touchMask,
  useMaskBrush,
} from '../model/mask-tool';
import { toggled } from '../model/named';
import { QUICK_TOOL, rubFor } from '../model/rub';
import { MaskPlace } from './mask-move';
import { NamedThings } from './named';
import { FINDS } from './tool-rows';

const TILE = 'shrink-0 pointer-coarse:size-11';
const ICON = 'size-4';

const shortOf = ({ width, height }: Size) => Math.min(width, height);
const px = (percent: number, short: number) =>
  Math.round((percent * short) / 10) / 10;

/* ---------- the brush ---------- */

/** Shows, or hides: what a stroke does; neither pressed, a part of the list is what is worked on. */
export function MaskWays({ photoId }: { photoId: string }) {
  const t = useT();
  const hold = useMaskHeld(photoId);
  const brush = useMaskBrush();
  const swap = useKeyLabels()(BRUSH_KEYS.swap.id);
  const inHand = !!hold && hasBrush(hold.row);
  const hides = strokeHides(brush);
  return (
    <fieldset
      aria-label={t('What the brush does')}
      aria-description={
        swap ? t('{key} swaps them.', { key: swap }) : undefined
      }
      className="m-0 flex shrink-0 gap-1 border-0 p-0"
    >
      {[
        { hide: false, name: t('Show', undefined, 'mask') },
        { hide: true, name: t('Hide', undefined, 'mask') },
      ].map(({ hide, name }) => (
        <BarChip
          key={name}
          data-mask-way={hide ? 'hide' : 'show'}
          pressed={inHand && hides === hide}
          onClick={() => takeBrush(hide)}
          className="shrink-0"
        >
          {name}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** A 0–100 value of the brush in a line. */
function BrushShare({
  of,
  name,
  least,
}: {
  of: 'soft' | 'cover';
  name: string;
  least: number;
}) {
  const id = useId();
  const value = useMaskBrush((s) => s[of]);
  return (
    <ValueLine
      id={id}
      name={name}
      value={value}
      unit="%"
      least={least}
      most={100}
      toSlider={(at) => at / 100}
      fromSlider={(at) => Math.max(least, Math.round(at * 100))}
      onChange={(next) => useMaskBrush.setState({ [of]: next })}
    />
  );
}

/** The brush's size in the photo's pixels, how soft it is, and how much a stroke takes. */
function BrushValues({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const size = usePxBrush(MASK_TOOL, shortOf(layerFrame(photo)));
  return (
    <div className="grid grid-cols-1">
      <ValueLine
        id={id}
        name={t('Brush size')}
        value={size}
        unit="px"
        least={PX_BRUSH.min}
        most={PX_BRUSH.max}
        toSlider={brushToSlider}
        fromSlider={brushFromSlider}
        onChange={(next) => setPxBrush(MASK_TOOL, next)}
      />
      <BrushShare of="soft" name={t('Softness')} least={0} />
      <BrushShare
        of="cover"
        name={t('Strength', undefined, 'brush')}
        least={1}
      />
    </div>
  );
}

/** The rest of the brush behind one button; how strong a stroke is stands on it once that isn't all. */
export function BrushButton({ photo }: { photo: Photo }) {
  const t = useT();
  const cover = useMaskBrush((s) => s.cover);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <BarChip
            aria-label={t('Brush: softness, strength')}
            className="min-w-[34px] shrink-0 px-2 tabular-nums"
          />
        }
      >
        <SlidersHorizontalIcon className={ICON} />
        {cover < 100 ? <span data-mask-strength>{cover}%</span> : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 font-studio">
        <BrushValues photo={photo} />
      </PopoverContent>
    </Popover>
  );
}

function BrushLine({ photo }: { photo: Photo }) {
  const t = useT();
  const size = usePxBrush(MASK_TOOL, shortOf(layerFrame(photo)));
  return (
    <div className="flex items-center gap-1.5">
      <MaskWays photoId={photo.id} />
      <NumberInput
        label={t('Brush size')}
        value={size}
        min={PX_BRUSH.min}
        max={PX_BRUSH.max}
        unit="px"
        onChange={(next) => setPxBrush(MASK_TOOL, next)}
        className="min-w-0 flex-1 [&>input]:pointer-coarse:h-11"
      />
      <BrushButton photo={photo} />
    </div>
  );
}

/* ---------- the parts ---------- */

const OPS: { op: AreaOp; name: string; icon: LucideIcon }[] = [
  { op: 'add', name: msg('Add'), icon: SquaresUniteIcon },
  { op: 'subtract', name: msg('Subtract'), icon: SquaresSubtractIcon },
  { op: 'intersect', name: msg('Intersect'), icon: SquaresIntersectIcon },
];

/** The three ways to combine, side by side. */
function OpButtons({
  value,
  label,
  onPick,
  disabled,
  className,
}: {
  value: AreaOp;
  label: string;
  onPick: (op: AreaOp) => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <span role="toolbar" aria-label={label} className={cn('flex', className)}>
      {OPS.map(({ op, name, icon: Icon }) => (
        <BarTile
          key={op}
          data-op={op}
          label={t(name, undefined, 'mask')}
          pressed={op === value}
          disabled={disabled}
          onClick={() => onPick(op)}
          icon={<Icon className="size-3.5" />}
          className="size-[22px] rounded-md pointer-coarse:size-11"
        />
      ))}
    </span>
  );
}

const atOf = ({ path, role }: MaskRow): RowAt => ({ path, role });
const isSame = (a: RowAt | null, b: RowAt) =>
  a?.role === b.role && a.path.join() === b.path.join();

/** One part: its sign and name (pressed, it is what is worked on), how it is combined, its eye, and the bin. */
function PartRow({
  photo,
  row,
  picked,
  locked,
}: {
  photo: Photo;
  row: MaskRow;
  picked: boolean;
  locked: boolean;
}) {
  const t = useT();
  const Icon = rowIcon(row);
  const name = rowName(photo, row, t);
  const at = atOf(row);
  return (
    <li
      data-mask-row={row.role}
      data-op={row.role === 'part' ? row.op : undefined}
      aria-current={picked || undefined}
      className="flex h-8 items-center gap-1 rounded-md pl-1.5 text-muted-foreground aria-current:bg-accent aria-current:text-foreground pointer-coarse:h-11"
    >
      <button
        type="button"
        aria-pressed={picked}
        onClick={() => pickRow(photo.id, at)}
        className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-3.5 shrink-0" />
        <span
          className={cn(
            'max-h-8 min-w-0 overflow-y-auto text-xs/4 [overflow-wrap:anywhere] scrollbar-none',
            row.off && 'line-through opacity-60',
          )}
        >
          {name}
        </span>
      </button>
      {row.role === 'part' ? (
        <OpButtons
          value={row.op}
          label={t('How {name} is combined', { name })}
          disabled={locked}
          onPick={(op) => {
            touchMask();
            if (op !== row.op) changeMaskRow(photo.id, at, { op });
          }}
          className="shrink-0 pointer-coarse:@max-[21rem]/mask:hidden"
        />
      ) : null}
      <BarTile
        label={
          row.off
            ? t('Turn {name} on', { name })
            : t('Turn {name} off', { name })
        }
        disabled={locked}
        onClick={() => {
          touchMask();
          changeMaskRow(photo.id, at, { off: !row.off });
        }}
        icon={
          row.off ? (
            <EyeOffIcon className="size-3.5" />
          ) : (
            <EyeIcon className="size-3.5" />
          )
        }
        className="size-6 rounded-md pointer-coarse:size-11"
      />
      <BarTile
        label={t('Take {name} out', { name })}
        disabled={locked}
        onClick={() => {
          touchMask();
          removeMaskRow(photo.id, at);
        }}
        icon={<Trash2Icon className="size-3.5" />}
        className="size-6 rounded-md pointer-coarse:size-11"
      />
    </li>
  );
}

/** What a mask is made of, the first on top; as tall however many there are. */
function Parts({
  photo,
  rows,
  at,
  locked,
  model,
}: {
  photo: Photo;
  rows: readonly MaskRow[];
  at: RowAt | null;
  locked: boolean;
  /** It is a cutout's, as its model made it. */
  model: boolean;
}) {
  const t = useT();
  return (
    <section
      aria-label={t('Parts of the mask')}
      className="h-26 overflow-y-auto rounded-lg border p-0.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent pointer-coarse:h-36"
    >
      {rows.length ? (
        <ol className="grid grid-cols-1 gap-px">
          {rows.map((row) => (
            <PartRow
              key={`${row.role} ${row.path.join()}`}
              photo={photo}
              row={row}
              picked={isSame(at, row)}
              locked={locked}
            />
          ))}
        </ol>
      ) : model ? (
        <p
          data-mask-row="model"
          className="m-0 flex h-8 items-center gap-1.5 px-1.5 text-xs text-muted-foreground"
        >
          <SquareUserIcon className="size-3.5 shrink-0" />
          {t('Subject')}
        </p>
      ) : (
        <p className="m-0 px-2 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('There is no mask yet. Paint on the photo, or add a part.')}
        </p>
      )}
    </section>
  );
}

type Added = {
  id: string;
  name: string;
  icon: LucideIcon;
  add: (photoId: string, op: AreaOp, event: React.MouseEvent) => void;
};

/** Those a press draws or finds, those that take a tool for it, then what is selected. */
const ADDED: readonly Added[] = [
  {
    id: 'linear',
    name: msg('Linear gradient'),
    icon: BlendIcon,
    add: (photoId, op) => addGradient(photoId, 'linear', op),
  },
  {
    id: 'radial',
    name: msg('Radial gradient'),
    icon: CircleDotDashedIcon,
    add: (photoId, op) => addGradient(photoId, 'radial', op),
  },
  ...FINDS.map(
    ({ thing, name, icon }): Added => ({
      id: thing,
      name,
      icon,
      add: (photoId, _, event) => void pressFind(photoId, thing, keysOf(event)),
    }),
  ),
];

const TOOLS: readonly { id: string; name: string }[] = [
  { id: QUICK_TOOL, name: msg('Quick selection') },
  { id: 'select-people', name: msg('People') },
  { id: 'select-object', name: msg('Object') },
  { id: 'select-color', name: msg('Color') },
  { id: 'depth-range', name: msg('Depth') },
  { id: 'select-rect', name: msg('Rectangle') },
  { id: 'select-ellipse', name: msg('Ellipse') },
  { id: 'select-lasso', name: msg('Lasso') },
];

const CHOICE =
  'h-8 justify-start px-2 text-xs font-normal pointer-coarse:h-11 whitespace-nowrap';

/** What a new part is looked for in, where a picture has two: its own, or the photo under it. */
function LookIn({ photo, id }: { photo: Photo; id: string }) {
  const t = useT();
  const now = lookInOf(photo, id);
  if (!now) return null;
  return (
    <fieldset
      aria-label={t('What it is looked for in')}
      className="m-0 flex gap-1 border-0 p-0"
    >
      {[
        { to: 'layer' as const, name: t('In this picture') },
        { to: 'under' as const, name: t('In the photo under it') },
      ].map(({ to, name }) => (
        <BarChip
          key={to}
          data-look-in={to}
          pressed={now === to}
          onClick={() => setMaskHold({ lookIn: to })}
          className="flex-auto px-1.5 text-xs"
        >
          {name}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** Adds a part: how it is combined, then what. */
export function AddPart({
  photo,
  id,
  locked,
  brief = false,
}: {
  photo: Photo;
  id: string;
  locked: boolean;
  /** Its sign alone, for a phone's row. */
  brief?: boolean;
}) {
  const t = useT();
  const hold = useMaskHeld(photo.id);
  const [open, setOpen] = useState(false);
  if (!hold) return null;
  const { op } = hold;
  const done = (add: () => void) => () => {
    setOpen(false);
    touchMask();
    add();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={locked}
        render={
          brief ? (
            <BarTile
              label={t('Add a part')}
              icon={<PlusIcon className={ICON} />}
              className={TILE}
            />
          ) : (
            <Button
              variant="outline"
              size="sm"
              data-add-part
              className="h-8 w-full justify-start rounded-lg text-xs pointer-coarse:h-11"
            />
          )
        }
      >
        {brief ? null : (
          <>
            <PlusIcon className="size-3.5" />
            {t('Add a part')}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="grid w-76 grid-cols-1 gap-2 p-2 font-studio"
      >
        <fieldset
          aria-label={t('How it is combined')}
          className="m-0 flex gap-1 border-0 p-0"
        >
          {OPS.map(({ op: each, name, icon: Icon }) => (
            <BarChip
              key={each}
              data-op={each}
              pressed={op === each}
              onClick={() => setMaskHold({ op: each })}
              className="flex-auto px-1.5 text-xs"
            >
              <Icon className="size-3.5" />
              {t(name, undefined, 'mask')}
            </BarChip>
          ))}
        </fieldset>
        <LookIn photo={photo} id={id} />
        <div className="grid grid-cols-2 gap-1">
          {ADDED.map(({ id: what, name, icon: Icon, add }) => (
            <Button
              key={what}
              variant="ghost"
              data-add={what}
              onClick={(event) => done(() => add(photo.id, op, event))()}
              className={CHOICE}
            >
              <Icon className="size-3.5" />
              {t(name)}
            </Button>
          ))}
          {TOOLS.map(({ id: tool, name }) => (
            <Button
              key={tool}
              variant="ghost"
              data-add={tool}
              // Its strokes add or take away, each up to where it ends.
              disabled={tool === QUICK_TOOL && op === 'intersect'}
              onClick={done(() => {
                rubFor(op);
                pressTool(photo.id, tool);
              })}
              className={CHOICE}
            >
              <ToolIcon id={tool} />
              {t(name)}
            </Button>
          ))}
          <Button
            variant="ghost"
            data-add="selection"
            disabled={!photo.area}
            onClick={done(() => void addSelectionToMask(photo.id, op))}
            className={CHOICE}
          >
            <SquareDashedIcon className="size-3.5" />
            {t('Current selection')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const TOOL_ICONS: Record<string, LucideIcon> = {
  'select-rect': SquareIcon,
  'select-ellipse': CircleDashedIcon,
};
function ToolIcon({ id }: { id: string }) {
  const Icon = TOOL_ICONS[id] ?? toolOf(id)?.icon;
  return Icon ? <Icon className="size-3.5" /> : null;
}

/* ---------- the values of the part picked ---------- */

/** A soft edge in the photo's pixels, in a line. */
function SoftLine({
  photo,
  name,
  value,
  disabled,
  onChange,
}: {
  photo: Photo;
  name: string;
  /** % of the shorter side. */
  value: number;
  disabled: boolean;
  onChange: (percent: number, press?: string) => void;
}) {
  const id = useId();
  const frame = layerFrame(photo);
  const short = shortOf(frame);
  const { most, slider } = reachOf('feather', frame);
  return (
    <ValueLine
      id={id}
      name={name}
      value={px(value, short)}
      unit="px"
      least={0}
      most={most}
      toSlider={(at) => toPlace(at, slider)}
      fromSlider={(at) => fromPlace(at, slider)}
      disabled={disabled}
      onChange={(next) => onChange((100 * next) / short, pressName())}
      className="min-w-0 flex-1"
    />
  );
}

/** A number a part was found by: it goes with the hand, and is kept as it is let go. */
function FoundLine({
  photo,
  row,
  of,
  name,
  value,
  most,
  unit,
}: {
  photo: Photo;
  row: MaskRow;
  of: string;
  name: string;
  value: number;
  most: number;
  unit?: string;
}) {
  const id = useId();
  const thing = rowThing(row)?.thing;
  const [press, setPress] = useState<string | null>(null);
  if (!thing) return null;
  const at = atOf(row);
  return (
    <ValueLine
      id={id}
      name={name}
      value={Math.round(value)}
      unit={unit}
      least={0}
      most={most}
      toSlider={(each) => each / most}
      fromSlider={(place) => Math.round(place * most)}
      onPress={(down) => {
        if (down) {
          setPress(`found:${id}:${performance.now()}`);
          return;
        }
        // Once the hand is off, kept as what it finds with that.
        if (press) void findRowAgain(photo.id, thing, at, { press });
        setPress(null);
      }}
      onChange={(next) => {
        if (press) changeFoundRow(photo.id, at, { [of]: next }, press);
        else void findRowAgain(photo.id, thing, at, { values: { [of]: next } });
      }}
      className="min-w-0 flex-1"
    />
  );
}

/** Which parts of a person are in. */
function PersonParts({ photo, row }: { photo: Photo; row: MaskRow }) {
  const t = useT();
  const found = rowThing(row);
  if (found?.asked.kind !== 'people') return null;
  const { parts } = found.asked;
  const toggle = (part: PersonPart) => {
    const others = parts.filter((each) => each !== 'person' && each !== part);
    const next =
      part === 'person'
        ? []
        : parts.includes(part)
          ? others
          : PERSON_PARTS.filter(
              (each) => each === part || others.includes(each),
            );
    void findRowAgain(photo.id, 'people', atOf(row), {
      values: { parts: next.length ? next : ['person'] },
    });
  };
  return (
    <fieldset
      aria-label={t('Parts of them')}
      className="m-0 flex flex-wrap gap-1 border-0 p-0"
    >
      {PERSON_PARTS.map((part) => (
        <BarChip
          key={part}
          pressed={parts.includes(part)}
          onClick={() => toggle(part)}
          className="h-8 shrink-0 border px-2 text-xs aria-pressed:border-brand/40 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:min-w-11"
        >
          {t(PART_NAMES[part])}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** What is found by values that can be changed. */
const FOUND_BY = ['color', 'range', 'depth', 'focus', 'people', 'named'];

/** What a found part goes by: how near its color, how far it is, which parts of a person. */
function FoundValues({ photo, row }: { photo: Photo; row: MaskRow }) {
  const t = useT();
  const asked = rowThing(row)?.asked;
  switch (asked?.kind) {
    case 'color':
      return (
        <FoundLine
          photo={photo}
          row={row}
          of="tolerance"
          name={t('Tolerance')}
          value={asked.tolerance}
          most={255}
        />
      );
    case 'range':
      return (
        <FoundLine
          photo={photo}
          row={row}
          of="fuzziness"
          name={t('Reach of a ready color')}
          value={asked.fuzziness}
          most={200}
        />
      );
    case 'focus':
      return (
        <FoundLine
          photo={photo}
          row={row}
          of="range"
          name={t('How much is in focus')}
          value={asked.range}
          most={100}
        />
      );
    case 'depth':
      return (
        <>
          <FoundLine
            photo={photo}
            row={row}
            of="near"
            name={t('Nearest')}
            value={asked.near}
            most={100}
          />
          <FoundLine
            photo={photo}
            row={row}
            of="far"
            name={t('Farthest')}
            value={asked.far}
            most={100}
          />
          <FoundLine
            photo={photo}
            row={row}
            of="feather"
            name={t('Softness')}
            value={asked.feather}
            most={100}
          />
        </>
      );
    case 'people':
      return <PersonParts photo={photo} row={row} />;
    case 'named':
      return (
        <NamedThings
          named={asked}
          onToggle={(at) =>
            void findRowAgain(photo.id, 'named', atOf(row), {
              values: { boxes: toggled(asked.boxes, at) },
            })
          }
        />
      );
    default:
      return null;
  }
}

const same = (value: number) => value;

/**
 * One line, as tall whatever is picked: the soft edge of the part picked,
 * and what it was found by behind a button; with none, that of all the mask, and its density.
 */
function PickedLine({
  photo,
  row,
  feather,
  density,
  some,
  locked,
}: {
  photo: Photo;
  row: MaskRow | null;
  feather: number;
  /** How much it hides, %; null where it takes none. */
  density: number | null;
  some: boolean;
  locked: boolean;
}) {
  const t = useT();
  const densityId = useId();
  const busy = useFinding(({ now }) =>
    now?.photoId === photo.id ? now.thing : null,
  );
  if (!row || row.role === 'brush') {
    return (
      <div className="space-y-1">
        <SoftLine
          photo={photo}
          name={t('Soften edge')}
          value={feather}
          disabled={!some || locked}
          onChange={(next, press) => {
            touchMask();
            featherMask(photo.id, next, press);
          }}
        />
        {density === null ? null : (
          <ValueLine
            id={densityId}
            name={t('Mask density')}
            value={density}
            unit="%"
            least={0}
            most={100}
            toSlider={same}
            fromSlider={same}
            disabled={!some || locked}
            onChange={(next) => {
              touchMask();
              thinMask(photo.id, next, pressName());
            }}
          />
        )}
      </div>
    );
  }
  if (row.role === 'edge') {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={locked}
        onClick={() => refineHeld(photo.id)}
        className="h-9 w-full rounded-lg text-xs pointer-coarse:h-11"
      >
        <SparklesIcon className="size-3.5" />
        {t('Refine this edge again')}
      </Button>
    );
  }
  const found = rowThing(row);
  const at = atOf(row);
  const values = found && FOUND_BY.includes(found.asked.kind);
  const { shape } = row;
  return (
    <div className="flex items-center gap-1">
      {shape.kind === 'radial' ? (
        <SoftShare photo={photo} at={at} shape={shape} disabled={locked} />
      ) : (
        <SoftLine
          photo={photo}
          name={t('Soft edge')}
          value={row.soft}
          // A gradient is soft by how far apart its ends are.
          disabled={locked || shape.kind === 'linear'}
          onChange={(soft, press) => {
            touchMask();
            changeMaskRow(photo.id, at, { soft }, { press });
          }}
        />
      )}
      {values ? (
        <Popover>
          <PopoverTrigger
            disabled={locked}
            render={
              <BarTile
                data-found-values
                label={t('What it is found by')}
                icon={<Settings2Icon className={ICON} />}
                className={TILE}
              />
            }
          />
          <PopoverContent align="end" className="w-72 font-studio">
            <FoundValues photo={photo} row={row} />
          </PopoverContent>
        </Popover>
      ) : null}
      {found ? (
        <BarTile
          data-find-again
          label={t('Find it again in the photo as it is now')}
          aria-busy={busy === found.thing}
          disabled={locked}
          onClick={() => void findRowAgain(photo.id, found.thing, at)}
          icon={<RefreshCwIcon className={ICON} />}
          className={TILE}
        />
      ) : null}
    </div>
  );
}

/** How far in from its edge a round gradient fades. */
function SoftShare({
  photo,
  at,
  shape,
  disabled,
}: {
  photo: Photo;
  at: RowAt;
  shape: Extract<MaskRow['shape'], { kind: 'radial' }>;
  disabled: boolean;
}) {
  const t = useT();
  const id = useId();
  return (
    <ValueLine
      id={id}
      name={t('Softness')}
      value={Math.round(shape.feather)}
      unit="%"
      least={0}
      most={100}
      toSlider={(value) => value / 100}
      fromSlider={(place) => Math.round(place * 100)}
      disabled={disabled}
      onChange={(feather) => {
        touchMask();
        changeMaskRow(
          photo.id,
          at,
          { shape: { ...shape, feather } },
          { press: pressName() },
        );
      }}
      className="min-w-0 flex-1"
    />
  );
}

/* ---------- all of it ---------- */

/** The colors the mask covers the photo in, and how strong. */
function CoverColors() {
  const t = useT();
  const id = useId();
  const { color, strength } = useCover();
  const next = useKeyLabels()(OVERLAY_KEYS.way.id);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <BarTile
            data-cover-color={color}
            label={t('Color of the cover: {name}', {
              name: t(COVER_NAMES[color]),
            })}
            shortcut={next}
            icon={
              <span
                className={cn(
                  'block size-4 rounded-full ring-1 ring-border',
                  COVER_FILL[color],
                )}
              />
            }
            className={TILE}
          />
        }
      />
      <PopoverContent
        align="end"
        className="grid w-72 grid-cols-1 gap-2 font-studio"
      >
        <fieldset
          aria-label={t('Color of the cover')}
          className="m-0 flex gap-1 border-0 p-0"
        >
          {COVER_COLORS.map((each) => (
            <BarTile
              key={each}
              data-cover={each}
              label={t(COVER_NAMES[each])}
              pressed={each === color}
              onClick={() => setCover({ color: each })}
              icon={
                <span
                  className={cn(
                    'block size-5 rounded-full ring-1 ring-border',
                    COVER_FILL[each],
                  )}
                />
              }
              className={TILE}
            />
          ))}
        </fieldset>
        <ValueLine
          id={id}
          name={t('Strength', undefined, 'cover')}
          value={strength}
          unit="%"
          least={STRENGTH.min}
          most={STRENGTH.max}
          toSlider={(value) =>
            (value - STRENGTH.min) / (STRENGTH.max - STRENGTH.min)
          }
          fromSlider={(at) =>
            Math.round(STRENGTH.min + at * (STRENGTH.max - STRENGTH.min))
          }
          onChange={(value) => setCover({ strength: value })}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Refines, turns round, switches off, selects or takes away all of the mask, and how it shows. */
export function WholeMask({
  photo,
  id,
  rows,
  parts,
  off,
  kept,
  locked,
}: {
  photo: Photo;
  id: string;
  rows: number;
  /** It is drawn of parts, not what a model keeps. */
  parts: boolean;
  off: boolean;
  /** It is what a cutout keeps: hidden, it is that layer that is. */
  kept: boolean;
  locked: boolean;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { covers, alone } = useMaskCover(photo);
  const moving = !!useMaskHeld(photo.id)?.moving;
  const stays = maskStays(photo, id);
  const none = !rows || locked;
  const did = (what: () => unknown) => () => {
    touchMask();
    what();
  };
  return (
    <div
      role="toolbar"
      aria-label={t('All of the mask')}
      className="flex flex-wrap gap-0.5"
    >
      <BarTile
        data-mask-cover
        label={t('Cover')}
        shortcut={keyOf(OVERLAY_KEYS.next.id)}
        pressed={covers}
        onClick={() => toggleCover(photo.id)}
        icon={<BlendIcon className={ICON} />}
        className={TILE}
      />
      <CoverColors />
      <BarTile
        data-mask-alone
        label={t('The mask alone')}
        pressed={alone}
        onClick={toggleAlone}
        icon={
          <span className="block size-4 rounded-xs bg-linear-to-r from-black from-50% to-white to-50% ring-1 ring-border" />
        }
        className={TILE}
      />
      <BarTile
        data-mask-refine
        label={t('Refine edge')}
        disabled={none}
        onClick={() => refineHeld(photo.id)}
        icon={<SparklesIcon className={ICON} />}
        className={TILE}
      />
      <BarTile
        data-mask-move
        label={t('Move the mask alone')}
        pressed={moving}
        disabled={none || !parts}
        onClick={did(() => setMaskHold({ moving: !moving }))}
        icon={<ScalingIcon className={ICON} />}
        className={TILE}
      />
      {stays === null ? null : (
        <BarTile
          data-mask-tied={!stays}
          label={
            stays
              ? t('Stays where it is as the layer moves')
              : t('Moves with its layer')
          }
          pressed={!stays}
          disabled={none}
          onClick={did(() => tieMask(photo.id, id, !stays))}
          icon={
            stays ? (
              <UnlinkIcon className={ICON} />
            ) : (
              <LinkIcon className={ICON} />
            )
          }
          className={TILE}
        />
      )}
      <BarTile
        data-mask-invert
        label={t('Invert')}
        disabled={none}
        onClick={did(() => invertMask(photo.id))}
        icon={<ContrastIcon className={ICON} />}
        className={TILE}
      />
      <BarTile
        data-mask-select
        label={t('To selection')}
        disabled={!rows}
        onClick={() => void maskToSelection(photo.id, id)}
        icon={<SquareDashedIcon className={ICON} />}
        className={TILE}
      />
      {kept ? null : (
        <BarTile
          data-mask-off
          label={off ? t('Turn the mask on') : t('Turn the mask off')}
          disabled={none}
          pressed={off}
          onClick={did(() => switchMask(photo.id, id))}
          icon={
            off ? <EyeOffIcon className={ICON} /> : <EyeIcon className={ICON} />
          }
          className={TILE}
        />
      )}
      <BarTile
        data-mask-remove
        label={t('Remove the mask')}
        disabled={none}
        onClick={did(() => removeMask(photo.id))}
        icon={<Trash2Icon className={ICON} />}
        className={TILE}
      />
    </div>
  );
}

/** The mask tool's options: the brush, the parts the mask is made of, the one picked, and all of it. */
export function MaskOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const hold = useMaskHeld(photoId);
  if (!photo || !hold) return null;
  const { id, row: at } = hold;
  const { mask, rows, locked } = maskState(photo, id);
  if (!mask) {
    return (
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t(
          'This layer shows by how light another one is. Turn that off to give it a mask of its own.',
        )}
      </p>
    );
  }
  const row = at ? (rows.find((each) => isSame(at, each)) ?? null) : null;
  return (
    <div className="@container/mask grid grid-cols-1 gap-1.5">
      <BrushLine photo={photo} />
      <LikeOptions tool="mask" />
      <Parts
        photo={photo}
        rows={rows}
        at={at}
        locked={locked}
        model={mask.is === 'model'}
      />
      <AddPart photo={photo} id={id} locked={locked} />
      <ThingCard photoId={photoId} things={PRESSED} />
      {row?.role === 'part' ? (
        <OpButtons
          value={row.op}
          label={t('How it is combined')}
          disabled={locked}
          onPick={(op) => {
            touchMask();
            if (op !== row.op) changeMaskRow(photoId, atOf(row), { op });
          }}
          className="hidden pointer-coarse:@max-[21rem]/mask:flex"
        />
      ) : null}
      <PickedLine
        photo={photo}
        row={row}
        feather={mask.feather}
        density={mask.place === 'keep' ? null : (mask.density ?? 100)}
        some={mask.is === 'parts'}
        locked={locked}
      />
      <WholeMask
        photo={photo}
        id={id}
        rows={mask.is === 'model' ? 1 : rows.length}
        parts={mask.is === 'parts'}
        off={mask.off}
        kept={mask.place === 'keep'}
        locked={locked}
      />
      {hold.moving ? <MaskPlace photo={photo} /> : null}
    </div>
  );
}

const PRESSED = FINDS.map(({ thing }) => thing);

/** The same in a phone's row: which way the brush paints, its size and strength; the parts and the rest are in the sheet. */
export function MaskPhoneRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const hold = useMaskHeld(photoId);
  const id = useId();
  const size = usePxBrush(MASK_TOOL, photo ? shortOf(layerFrame(photo)) : 1000);
  if (!photo || !hold) return null;
  return (
    <>
      <MaskWays photoId={photoId} />
      <div className="w-56 shrink-0">
        <ValueLine
          id={id}
          name={t('Size')}
          value={size}
          unit="px"
          least={PX_BRUSH.min}
          most={PX_BRUSH.max}
          toSlider={brushToSlider}
          fromSlider={brushFromSlider}
          onChange={(next) => setPxBrush(MASK_TOOL, next)}
          className="[&>label]:min-w-0"
        />
      </div>
      <BrushButton photo={photo} />
      <BarTile
        label={t('Cover')}
        onClick={() => toggleCover(photoId)}
        icon={<BlendIcon className={ICON} />}
        className={TILE}
      />
    </>
  );
}

/** What stays beside a phone's row: the way to the parts and the values. */
export function MaskPhoneEnd({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <BarTile
      label={t('Parts and values')}
      data-mask-sheet
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className={ICON} />}
      className={TILE}
    />
  );
}
