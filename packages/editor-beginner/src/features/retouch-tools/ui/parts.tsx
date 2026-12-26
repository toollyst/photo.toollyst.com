'use client';

import type { RetouchAim } from '@photo/doc';
import {
  BRUSH_KEYS,
  cn,
  layerFrame,
  msg,
  type Photo,
  takeTool,
  toolCommand,
  toolOf,
  useKeyLabels,
  useT,
} from '@photo/editor';
import type { PlaneEdges, ToneMode, ToneRange } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import {
  BrushIcon,
  ChevronDownIcon,
  CircleDotIcon,
  CrosshairIcon,
  EyeIcon,
  LinkIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  SparklesIcon,
  Undo2Icon,
} from 'lucide-react';
import { useId, useRef } from 'react';
import { toolsIn } from '../../../shared/lib/tool-order';
import { useFitting } from '../../../shared/lib/use-fitting';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { BrushSizeLine } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { RETOUCH_KEYS } from '../lib/keys';
import { STRAIGHT } from '../lib/turned';
import { setRetouchAim, useRetouchAim, useRetouchOn } from '../model/aim';
import {
  brushingOf,
  setStrokeBrushing,
  setStrokeSize,
  setStrokeTone,
  turnStroke,
} from '../model/change-stroke';
import {
  type PickedStroke,
  pickedLayer,
  useChangedStroke,
  usePickedStroke,
} from '../model/marks';
import { anotherPlace } from '../model/move-source';
import { planeIn, switchPlane, usePlane } from '../model/plane';
import {
  type BrushTool,
  DODGE,
  HEAL,
  type PaintTool,
  setBrushing,
  takesBack,
  useRetouch,
} from '../model/settings';
import {
  askSource,
  pickSource,
  turnSource,
  useAsksSource,
  useSource,
} from '../model/source';
import { aimLines, HELD_WORDS } from '../model/words';
import { SourceList } from './source-list';
import { TurnLines } from './turn-lines';

const ICON = 'size-4';

/** The retouching tools side by side: the one in hand, and the others a press away. */
export function ToolSwitch({
  photoId,
  tool,
}: {
  photoId: string;
  tool: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <div
      role="toolbar"
      aria-label={t('Retouching tools')}
      className="flex gap-1"
    >
      {toolsIn('retouch').map(({ id, name, icon: Icon }) => (
        <BarTile
          key={id}
          data-retouch-tool={id}
          label={t(name)}
          shortcut={keyOf(toolCommand(id))}
          pressed={id === tool}
          onClick={() => takeTool(photoId, id)}
          icon={<Icon className={ICON} />}
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
      ))}
    </div>
  );
}

/** The same on a phone: one tile, its name and the others in a menu. */
export function ToolMenu({ photoId, tool }: { photoId: string; tool: string }) {
  const t = useT();
  const held = toolOf(tool);
  if (!held) return null;
  const { icon: Icon, name } = held;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            data-retouch-menu
            aria-label={t('Retouching tools')}
            className="h-11 shrink-0 gap-1 px-2"
          />
        }
      >
        <Icon className={ICON} />
        <span className="whitespace-nowrap">{t(name)}</span>
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup
          value={tool}
          onValueChange={(next) => takeTool(photoId, String(next))}
        >
          {toolsIn('retouch').map((each) => (
            <DropdownMenuRadioItem
              key={each.id}
              value={each.id}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              <each.icon className={ICON} />
              {t(each.name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One thing to aim at, and what it means. */
function Aim({
  value,
  name,
  does,
}: {
  value: RetouchAim;
  name: string;
  does: string;
}) {
  return (
    <DropdownMenuRadioItem
      value={value}
      closeOnClick
      className="pointer-coarse:min-h-11"
    >
      <span className="grid min-w-0 gap-0.5">
        <span className="[overflow-wrap:anywhere]">{name}</span>
        <span className="text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">
          {does}
        </span>
      </span>
    </DropdownMenuRadioItem>
  );
}

/** What the tool works on, in one line; pressed, it offers the others. */
export function RetouchAimLine({ photo }: { photo: Photo }) {
  const t = useT();
  const aim = useRetouchAim(photo.id);
  const on = useRetouchOn(photo);
  const picture = useRetouchPicture(photo);
  const words = useRef<HTMLSpanElement>(null);
  const shown = useFitting(words, aimLines(on, t));
  return (
    <div className="grid grid-cols-1 gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          data-retouch-aim={on.on}
          className="-mx-1.5 flex h-7 min-w-0 items-center gap-1 rounded-md px-1.5 text-left text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        >
          <span className="sr-only">{t('What it works on:')} </span>
          <span
            ref={words}
            data-retouch-line
            className="min-w-0 flex-1 overflow-hidden whitespace-nowrap"
          >
            {shown}
          </span>
          <ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('What it works on')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={aim}
              onValueChange={(next) => setRetouchAim(photo, next as RetouchAim)}
            >
              <Aim
                value="auto"
                name={t('Auto')}
                does={t('The picture selected, or else the photo')}
              />
              <Aim
                value="photo"
                name={t('Photo')}
                does={t(
                  'Under all its adjustments: they can be changed after, and what is laid on it isn’t copied.',
                )}
              />
              {picture ? (
                <Aim
                  value="layer"
                  name={picture}
                  does={t('That picture alone: moved, it takes this with it.')}
                />
              ) : null}
              <Aim
                value="top"
                name={t('Over all that shows')}
                does={t(
                  'Reads the photo as it shows, with all that is on it. Change something under it, and it is drawn and filled again.',
                )}
              />
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {on.held ? (
        <p
          role="status"
          data-retouch-held={on.held}
          className="m-0 text-xs text-warning [overflow-wrap:anywhere]"
        >
          {t(HELD_WORDS[on.held])}
        </p>
      ) : null}
    </div>
  );
}

/** The name of the picture selected, that can be worked on alone. */
function useRetouchPicture(photo: Photo): string | null {
  const auto = useRetouchOn(photo, 'layer');
  return auto.on === 'layer' ? auto.name : null;
}

/** Only what is selected is painted on, while something is. */
export function InsideSwitch({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const inside = useRetouch((s) => s.inside);
  if (!photo.area) return null;
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t('Only inside the selection')}
      </label>
      <Switch
        id={id}
        data-retouch-inside
        checked={inside}
        onCheckedChange={(next) => useRetouch.setState({ inside: next })}
      />
    </div>
  );
}

/** Paints, or takes back what the tool painted. */
export function PaintOrBack({
  tool,
  paints,
}: {
  tool: BrushTool;
  paints: string;
}) {
  const t = useT();
  const back = useRetouch((s) => takesBack(tool, s));
  const swap = useKeyLabels()(BRUSH_KEYS.swap.id);
  return (
    <fieldset
      aria-label={t('What the brush does')}
      aria-description={
        swap ? t('{key} swaps them.', { key: swap }) : undefined
      }
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      <BarChip
        data-retouch-way="paint"
        pressed={!back}
        onClick={() => useRetouch.setState({ back: false })}
        className="min-w-0 flex-1"
      >
        <BrushIcon />
        {paints}
      </BarChip>
      <BarChip
        data-retouch-way="back"
        pressed={back}
        onClick={() => useRetouch.setState({ back: true })}
        className="min-w-0 flex-1"
      >
        <Undo2Icon />
        {t('Take back')}
      </BarChip>
    </fieldset>
  );
}

/** A 0–100 value of a brush, or of the stroke that is changed. */
function ShareLine({
  photoId,
  tool,
  changed,
  of,
  name,
  least,
}: {
  photoId: string;
  tool: PaintTool;
  changed: PickedStroke | null;
  of: 'soft' | 'cover' | 'flow';
  name: string;
  least: number;
}) {
  const id = useId();
  const next = useRetouch((s) => s.brushes[tool][of]);
  return (
    <ValueLine
      id={id}
      name={name}
      value={Math.round(changed ? brushingOf(changed.stroke)[of] : next)}
      unit="%"
      least={least}
      most={100}
      toSlider={(at) => at / 100}
      fromSlider={(at) => Math.max(least, Math.round(at * 100))}
      onChange={(value) =>
        changed
          ? setStrokeBrushing(photoId, changed, { [of]: value })
          : setBrushing(tool, { [of]: value })
      }
    />
  );
}

/** What the lines under it change: the strokes to come, or the one just painted or pressed. */
export function ScopeSwitch({
  photo,
  tool,
}: {
  photo: Photo;
  tool: PaintTool;
}) {
  const t = useT();
  const picked = usePickedStroke(photo);
  const changed = useChangedStroke(photo, tool);
  const some = picked?.kind === tool;
  return (
    <fieldset
      aria-label={t('What these change')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      <BarChip
        data-stroke-scope="next"
        pressed={!changed}
        onClick={() => useRetouch.setState({ scope: 'next' })}
        className="min-w-0 flex-1"
      >
        {t('Next strokes')}
      </BarChip>
      <BarChip
        data-stroke-scope="this"
        pressed={!!changed}
        disabled={!some}
        onClick={() => useRetouch.setState({ scope: 'this' })}
        className="min-w-0 flex-1"
      >
        {t('This stroke')}
      </BarChip>
    </fieldset>
  );
}

/** How a brush paints, or the stroke that is changed was painted: its size, softness, strength and flow; and what a pen's pressure changes. */
export function BrushLines({ photo, tool }: { photo: Photo; tool: PaintTool }) {
  const t = useT();
  const frame = layerFrame(photo);
  const changed = useChangedStroke(photo, tool);
  const line = { photoId: photo.id, tool, changed };
  const px = 100 / Math.min(frame.width, frame.height);
  return (
    <div className="grid grid-cols-1">
      <BrushSizeLine
        frame={frame}
        tool={tool}
        of={
          changed
            ? {
                size: Math.round(changed.stroke.size / px),
                onChange: (size) => setStrokeSize(photo.id, changed, size * px),
              }
            : undefined
        }
      />
      <ShareLine {...line} of="soft" name={t('Softness')} least={0} />
      <ShareLine
        {...line}
        of="cover"
        name={t('Strength', undefined, 'brush')}
        least={1}
      />
      <ShareLine {...line} of="flow" name={t('Flow')} least={1} />
      <SourceTurn photo={photo} tool={tool} changed={changed} />
      <PenChips />
    </div>
  );
}

/** How large, how turned and which way round what is copied lands; not along a plane, which says that itself. */
function SourceTurn({
  photo,
  tool,
  changed,
}: {
  photo: Photo;
  tool: PaintTool;
  changed: PickedStroke | null;
}) {
  const t = useT();
  const { id } = photo;
  const source = useSource(id, tool);
  const { on } = usePlane(id);
  const names = {
    size: t('Source size'),
    angle: t('Source angle'),
    flip: t('Flip the source'),
  };
  if (changed) {
    if (!changed.stroke.from || changed.plane) return null;
    return (
      <TurnLines
        of="source"
        value={changed.stroke.fromTransform ?? STRAIGHT}
        names={names}
        onChange={(turn, slides) => turnStroke(id, changed, turn, slides)}
      />
    );
  }
  if (!source || (on && source.photoId === id)) return null;
  return (
    <TurnLines
      of="source"
      value={source.turn}
      names={names}
      onChange={(turn) => turnSource(source.id, turn)}
    />
  );
}

/** What is copied goes along a wall or a floor, set by its corners on the photo. `of`: the plane of what is worked on. */
export function PlaneSwitch({
  photoId,
  of,
  onSwitch,
}: {
  photoId: string;
  of?: PlaneEdges;
  /** Besides: what is worked on goes along it too. */
  onSwitch?: () => void;
}) {
  const t = useT();
  const id = useId();
  const { on } = usePlane(photoId);
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <span className="flex min-w-0 items-center gap-1">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Along a plane')}
        </label>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Put the four corners on a wall or a floor. What is copied from farther along it comes in smaller.',
            )}
          </p>
        </HelpTip>
      </span>
      <Switch
        id={id}
        data-plane-switch
        checked={on}
        onCheckedChange={(next) => {
          switchPlane(photoId, next, of);
          onSwitch?.();
        }}
      />
    </div>
  );
}

/** The same for a tool that paints: not while it copies from another photo. */
export function PaintPlane({ photo, tool }: { photo: Photo; tool: PaintTool }) {
  const source = useSource(photo.id, tool);
  const picked = usePickedStroke(photo);
  return source && source.photoId !== photo.id ? null : (
    <PlaneSwitch
      photoId={photo.id}
      of={picked?.plane ?? planeIn(pickedLayer(photo)?.step)}
    />
  );
}

/** What pressing a pen harder makes more of. */
export function PenChips({ sizeOnly = false }: { sizeOnly?: boolean }) {
  const t = useT();
  const pen = useRetouch((s) => s.pen);
  const set = (of: Partial<typeof pen>) =>
    useRetouch.setState({ pen: { ...pen, ...of } });
  return (
    <fieldset
      aria-label={t('Pen pressure')}
      className="m-0 flex min-h-9 min-w-0 items-center justify-between gap-2 border-0 p-0"
    >
      <span className="text-(length:--text-ui) whitespace-nowrap">
        {t('Pen pressure')}
      </span>
      <span className="flex gap-1">
        <BarChip
          pressed={pen.size}
          onClick={() => set({ size: !pen.size })}
          className="h-7 px-2"
        >
          {t('Width')}
        </BarChip>
        {sizeOnly ? null : (
          <BarChip
            pressed={pen.cover}
            onClick={() => set({ cover: !pen.cover })}
            className="h-7 px-2"
          >
            {t('Strength', undefined, 'brush')}
          </BarChip>
        )}
      </span>
    </fieldset>
  );
}

/** Where strokes copy from: put there by the next press, by itself again, another place, and what shows of it. */
export function SourceLine({ photo, tool }: { photo: Photo; tool: PaintTool }) {
  const t = useT();
  const { id } = photo;
  const source = useSource(id, tool);
  const asks = useAsksSource(id, tool);
  const picked = usePickedStroke(photo);
  const { aligned, peeks, dots } = useRetouch();
  const key = useKeyLabels()(RETOUCH_KEYS.other.id);
  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <SetSource photoId={id} tool={tool} />
        {tool === HEAL ? (
          <BarChip
            data-source-auto
            pressed={!source && !asks}
            onClick={() => pickSource(id, tool, null)}
            className="px-2"
          >
            <SparklesIcon />
            {t('By itself')}
          </BarChip>
        ) : null}
        {tool === HEAL && picked?.kind === HEAL && !picked.elsewhere ? (
          <BarTile
            data-source-other
            label={t('Copy from another place')}
            shortcut={key}
            onClick={() => void anotherPlace(id)}
            icon={<RefreshCwIcon className={ICON} />}
            className="pointer-coarse:size-11"
          />
        ) : null}
      </div>
      <SourceList photo={photo} tool={tool} />
      <div
        role="toolbar"
        aria-label={t('What shows of where it copies from')}
        className="flex gap-1"
      >
        {[
          {
            of: 'aligned',
            name: t('Goes along with the brush'),
            on: aligned,
            icon: LinkIcon,
          },
          {
            of: 'peeks',
            name: t('Show it in the brush'),
            on: peeks,
            icon: EyeIcon,
          },
          {
            of: 'dots',
            name: t('Mark earlier strokes'),
            on: dots,
            icon: CircleDotIcon,
          },
        ].map(({ of, name, on, icon: Icon }) => (
          <BarTile
            key={of}
            data-source-shows={of}
            label={name}
            pressed={on}
            onClick={() => useRetouch.setState({ [of]: !on })}
            icon={<Icon className={ICON} />}
            className="pointer-coarse:size-11"
          />
        ))}
      </div>
    </div>
  );
}

/** The next press says where to copy from: what ⌥ does where there is a keyboard. */
export function SetSource({
  photoId,
  tool,
  brief = false,
}: {
  photoId: string;
  tool: PaintTool;
  brief?: boolean;
}) {
  const t = useT();
  const asks = useAsksSource(photoId, tool);
  const press = () => askSource(photoId, asks ? null : tool);
  return brief ? (
    <BarTile
      data-source-set
      label={t('Set source')}
      pressed={asks}
      onClick={press}
      icon={<CrosshairIcon className={ICON} />}
      className="size-11 shrink-0"
    />
  ) : (
    <BarChip data-source-set pressed={asks} onClick={press} className="px-2">
      <CrosshairIcon />
      {t('Set source')}
    </BarChip>
  );
}

const MODES: { mode: ToneMode; name: string }[] = [
  { mode: 'dodge', name: msg('Lighten') },
  { mode: 'burn', name: msg('Darken') },
  { mode: 'desaturate', name: msg('Less color') },
  { mode: 'saturate', name: msg('More color') },
];
const RANGES: { range: ToneRange; name: string }[] = [
  { range: 'shadows', name: msg('Shadows') },
  { range: 'midtones', name: msg('Midtones') },
  { range: 'highlights', name: msg('Highlights') },
];

/** What the tone brush does, and to which tones; sponges have none. */
export function ToneLines({ photo }: { photo: Photo }) {
  const t = useT();
  const next = useRetouch();
  const changed = useChangedStroke(photo, DODGE);
  const tone = changed ? (changed.stroke.tone ?? 'dodge') : next.tone;
  const range = changed ? (changed.stroke.range ?? 'midtones') : next.range;
  const set = (to: { tone: ToneMode } | { range: ToneRange }) =>
    changed ? setStrokeTone(photo.id, changed, to) : useRetouch.setState(to);
  const sponge = tone === 'saturate' || tone === 'desaturate';
  return (
    <div className="grid grid-cols-1 gap-2">
      <fieldset
        aria-label={t('What the brush does')}
        className="m-0 grid min-w-0 grid-cols-2 gap-1 border-0 p-0"
      >
        {MODES.map(({ mode, name }) => (
          <BarChip
            key={mode}
            data-tone={mode}
            pressed={tone === mode}
            onClick={() => set({ tone: mode })}
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <fieldset
        aria-label={t('Which tones')}
        disabled={sponge}
        className={cn(
          'm-0 flex min-w-0 gap-1 border-0 p-0',
          sponge && 'opacity-50',
        )}
      >
        {RANGES.map(({ range: each, name }) => (
          <BarChip
            key={each}
            data-tone-range={each}
            pressed={range === each}
            disabled={sponge}
            onClick={() => set({ range: each })}
            className="min-w-0 flex-1 px-1.5"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
    </div>
  );
}

/** The tone brush's way in a phone's row: a menu of the four. */
export function ToneMenu() {
  const t = useT();
  const tone = useRetouch((s) => s.tone);
  const now = MODES.find(({ mode }) => mode === tone) ?? MODES[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            data-tone-menu
            aria-label={t('What the brush does')}
            className="h-11 shrink-0 gap-1 px-2"
          />
        }
      >
        {t(now.name)}
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuRadioGroup
          value={tone}
          onValueChange={(next) =>
            useRetouch.setState({ tone: next as ToneMode })
          }
        >
          {MODES.map(({ mode, name }) => (
            <DropdownMenuRadioItem
              key={mode}
              value={mode}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              {t(name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The photo's dust and specks in black and white, and how faint a one shows. */
export function SpotsLines() {
  const t = useT();
  const id = useId();
  const { spots, sensitivity } = useRetouch();
  return (
    <div className="grid grid-cols-1">
      <BarChip
        data-show-spots
        pressed={spots}
        onClick={() => useRetouch.setState({ spots: !spots })}
        className="justify-self-start"
      >
        <ScanSearchIcon />
        {t('Show spots')}
      </BarChip>
      {spots ? (
        <ValueLine
          id={id}
          name={t('Sensitivity')}
          value={sensitivity}
          least={0}
          most={100}
          toSlider={(at) => at / 100}
          fromSlider={(at) => Math.round(at * 100)}
          onChange={(next) => useRetouch.setState({ sensitivity: next })}
        />
      ) : null}
    </div>
  );
}
