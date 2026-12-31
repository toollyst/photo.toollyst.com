'use client';

import type { Step } from '@photo/doc';
import { layerFrame, msg, type Photo, usePicked, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Switch } from '@photo/ui/components/switch';
import {
  ChevronDownIcon,
  ExpandIcon,
  EyeIcon,
  type LucideIcon,
  MoveLeftIcon,
  PointerIcon,
  ShieldIcon,
  ShieldOffIcon,
  ShrinkIcon,
  SwatchBookIcon,
  TornadoIcon,
  Undo2Icon,
  WavesIcon,
} from 'lucide-react';
import { useId } from 'react';

import { useInside } from '../../../shared/lib/use/use-inside';
import { useRetouchOn } from '../../../shared/model/stage/aim';
import { useOnlyInside } from '../../../shared/model/tools/inside';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { InsideSwitch } from '../../../shared/ui/inside-switch';
import { PenChips } from '../../../shared/ui/pen-chips';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ToolMenu } from '../../../shared/ui/tool-switch';
import {
  howOf,
  liquifyLayer,
  putPush,
  setLiquify,
  strokesIn,
} from '../model/liquify';
import {
  LIQUIFY,
  type LiquifyWay,
  setLiquifyBrush,
  useLiquify,
} from '../model/settings';
import { shapesUnder, useShapesUnder } from '../model/shapes-under';
import {
  Head,
  ICON,
  RESHAPING,
  RowMore,
  TakeAllBack,
  usePhotoOf,
} from './parts';
import { ShapeLiquifyOptions, ShapeLiquifyRow } from './shape-liquify-options';

const WAYS: { way: LiquifyWay; name: string; icon: LucideIcon }[] = [
  { way: 'push', name: msg('Push'), icon: PointerIcon },
  { way: 'restore', name: msg('Put back'), icon: Undo2Icon },
  { way: 'smooth', name: msg('Smooth out'), icon: WavesIcon },
  { way: 'twirl', name: msg('Twirl'), icon: TornadoIcon },
  { way: 'pucker', name: msg('Pinch'), icon: ShrinkIcon },
  { way: 'bloat', name: msg('Swell'), icon: ExpandIcon },
  { way: 'push-left', name: msg('Push aside'), icon: MoveLeftIcon },
  { way: 'freeze', name: msg('Freeze'), icon: ShieldIcon },
];

/** What liquify goes on with now. */
function useLayer(photo: Photo): Step | null {
  const on = useRetouchOn(photo);
  const onlyInside = useOnlyInside((s) => s.inside);
  const kept = useInside(photo);
  return liquifyLayer(photo, on, onlyInside && photo.area ? kept : null);
}

const takeWay = (way: LiquifyWay) => useLiquify.setState({ way, back: false });

/** All of a photo, and past its corners, in one press of a brush. */
const ALL = { size: 500, soft: 1, strength: 100, points: [0.5, 0.5] };

/** What is held where it is: swapped with the rest, let go of, seen. */
function Frozen({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const marks = useLiquify((s) => s.marks);
  const pinned = useLiquify((s) => s.pinned);
  const some = strokesIn(step).some(
    ({ mode }) => mode === 'freeze' || mode === 'invert',
  );
  const all = (mode: 'invert' | 'thaw') =>
    void putPush(
      photo.id,
      { erase: false, ...ALL, mode },
      {
        selected:
          photo.area && useOnlyInside.getState().inside ? photo.area : null,
        pinned: step ? howOf(step).pinned : pinned,
      },
    );
  return (
    <fieldset
      aria-label={t('What is frozen')}
      className="m-0 flex min-w-0 flex-wrap items-center gap-1 border-0 p-0"
    >
      <BarChip data-frozen="invert" onClick={() => all('invert')}>
        <SwatchBookIcon />
        {t('Swap frozen')}
      </BarChip>
      <BarChip data-frozen="thaw" disabled={!some} onClick={() => all('thaw')}>
        <ShieldOffIcon />
        {t('Thaw all')}
      </BarChip>
      <BarTile
        data-frozen="marks"
        label={t('Show what is frozen')}
        pressed={marks}
        onClick={() => useLiquify.setState({ marks: !marks })}
        icon={<EyeIcon className={ICON} />}
        className="pointer-coarse:size-11"
      />
    </fieldset>
  );
}

/** How much of all that was pushed is done, whether the photo's edges are held, and all of it taken back. */
function Whole({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const id = useId();
  const edges = useId();
  const first = useLiquify((s) => s.pinned);
  const { amount, pinned } = step
    ? howOf(step)
    : { amount: 100, pinned: first };
  return (
    <div className="grid grid-cols-1">
      <ValueLine
        id={id}
        name={t('How much')}
        value={amount}
        unit="%"
        least={0}
        most={100}
        disabled={!step}
        toSlider={(value) => value / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(next) => step && setLiquify(photo, step, { amount: next })}
      />
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={edges}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Hold the edges')}
        </label>
        <Switch
          id={edges}
          data-liquify-pinned
          checked={pinned}
          onCheckedChange={(next) => {
            useLiquify.setState({ pinned: next });
            if (step) setLiquify(photo, step, { pinned: next });
          }}
        />
      </div>
      <TakeAllBack
        photoId={photo.id}
        stepId={step?.id ?? null}
        label="Take back liquify"
      />
    </div>
  );
}

const ABOUT = [
  msg('Drag the photo with the brush. Hold ⌥ to put it back.'),
  msg(
    'Freeze what should stay straight behind it, a door or a wall, and then push.',
  ),
  msg('Twirl, Pinch and Swell go on for as long as you press.'),
];

/** Liquify's options, in the column. */
export function LiquifyOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <OptionsOf photo={photo} /> : null;
}

/** Of the shapes selected; of the photo else. */
function OptionsOf({ photo }: { photo: Photo }) {
  return useShapesUnder(photo).length ? (
    <ShapeLiquifyOptions photo={photo} />
  ) : (
    <Options photo={photo} />
  );
}

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const soft = useId();
  const strong = useId();
  const { way, brushes, back } = useLiquify();
  const brush = brushes[way];
  const step = useLayer(photo);
  const share = (value: number) => value / 100;
  const from = (at: number) => Math.max(1, Math.round(at * 100));
  return (
    <div className="grid grid-cols-1 gap-3">
      <Head photo={photo} tool={LIQUIFY} about={ABOUT} />
      <fieldset
        aria-label={t('What the brush does')}
        className="m-0 grid min-w-0 grid-cols-2 gap-1 border-0 p-0"
      >
        {WAYS.map(({ way: each, name, icon: Icon }) => (
          <BarChip
            key={each}
            data-liquify-way={each}
            pressed={way === each && !back}
            onClick={() => takeWay(each)}
            className="min-w-0 justify-start"
          >
            <Icon />
            {t(name, undefined, 'liquify')}
          </BarChip>
        ))}
      </fieldset>
      <div className="grid grid-cols-1">
        <BrushSizeLine frame={layerFrame(photo)} tool={LIQUIFY} />
        <ValueLine
          id={soft}
          name={t('Softness')}
          value={brush.soft}
          unit="%"
          least={1}
          most={100}
          toSlider={share}
          fromSlider={from}
          onChange={(next) => setLiquifyBrush(way, { soft: next })}
        />
        <ValueLine
          id={strong}
          name={t('Strength', undefined, 'brush')}
          value={brush.strength}
          unit="%"
          least={1}
          most={100}
          toSlider={share}
          fromSlider={from}
          onChange={(next) => setLiquifyBrush(way, { strength: next })}
        />
        <PenChips />
      </div>
      <Frozen photo={photo} step={step} />
      <InsideSwitch photo={photo} />
      <Whole photo={photo} step={step} />
    </div>
  );
}

/** The same in a phone's row. */
export function LiquifyRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <RowOf photo={photo} /> : null;
}

function RowOf({ photo }: { photo: Photo }) {
  return useShapesUnder(photo).length ? (
    <ShapeLiquifyRow photo={photo} />
  ) : (
    <Row photo={photo} />
  );
}

function Row({ photo }: { photo: Photo }) {
  const t = useT();
  const { way } = useLiquify();
  const now = WAYS.find((each) => each.way === way) ?? WAYS[0];
  return (
    <>
      <ToolMenu photoId={photo.id} tool={LIQUIFY} {...RESHAPING} brief />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <BarChip
              data-liquify-menu
              aria-label={t('What the brush does')}
              className="h-11 shrink-0 gap-1 px-2"
            />
          }
        >
          <now.icon className={ICON} />
          {t(now.name, undefined, 'liquify')}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <DropdownMenuRadioGroup
            value={way}
            onValueChange={(next) => takeWay(next as LiquifyWay)}
          >
            {WAYS.map(({ way: each, name, icon: Icon }) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                className="pointer-coarse:min-h-11"
              >
                <Icon className={ICON} />
                {t(name, undefined, 'liquify')}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <BrushSizeRow frame={layerFrame(photo)} tool={LIQUIFY} />
    </>
  );
}

/** What stays beside Done: put back, and the rest of the options. */
export function LiquifyMore({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const back = useLiquify((s) => s.back);
  // An outline has nothing to be put back to: Undo does that.
  if (photo && shapesUnder(photo, usePicked.getState().ids).length) {
    return <RowMore photoId={photoId} />;
  }
  return (
    <RowMore photoId={photoId}>
      <BarTile
        data-liquify-back
        label={t('Put back', undefined, 'liquify')}
        pressed={back}
        onClick={() => useLiquify.setState({ back: !back })}
        icon={<Undo2Icon className={ICON} />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </RowMore>
  );
}
