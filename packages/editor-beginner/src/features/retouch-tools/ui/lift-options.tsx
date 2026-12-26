'use client';

import type { EraseBy, PatchMode, Step } from '@photo/doc';
import {
  itemsOf,
  modelsHere,
  movePatchTo,
  msg,
  type Photo,
  stopFinding,
  useT,
  withThing,
} from '@photo/editor';
import type { Area } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ChevronDownIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
} from 'lucide-react';
import { useId } from 'react';

import { setFillBy, useFillBy } from '../../../shared/model/area-work';
import { selectedLayer } from '../../../shared/model/layer-values';
import { useMoving } from '../../../shared/model/moving';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { MarginLine } from '../../../shared/ui/margin-line';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  fillAround,
  flipped,
  matchOf,
  modeOf,
  type Put,
  putOf,
  SIZES,
  spareOf,
  useNextLift,
} from '../model/lift';
import { dropPatch, patchIn, shareOf, usePatches } from '../model/patch';

const ICON = 'size-4';
/** Named by the line they are mirrored over. */
const MIRRORED = { across: FlipVertical2Icon, down: FlipHorizontal2Icon };

/** What the tool does with what it is on, and doing something else: of a layer that is there, moved becomes copied and back. */
function useMode(photo: Photo) {
  const t = useT();
  const next = useMoving((s) => s.mode);
  const up = usePatches((s) => s.up[photo.id]);
  const step = patchIn(photo, up);
  const now = modeOf(step, next);
  const pick = (mode: PatchMode) => {
    if (mode === now) return;
    useMoving.setState({ mode });
    if (step && now !== 'patch' && mode !== 'patch') {
      selectedLayer(photo, step).set({ mode });
    } else if (step) dropPatch(photo.id);
  };
  const modes: { mode: PatchMode; name: string }[] = [
    { mode: 'patch', name: t('Cover', undefined, 'patch') },
    { mode: 'move', name: t('Move', undefined, 'patch') },
    { mode: 'extend', name: t('Copy', undefined, 'patch') },
  ];
  return { now, modes, pick };
}

/** Covers what it is on with another place, or takes it somewhere. */
export function ModeSwitch({ photo }: { photo: Photo }) {
  const t = useT();
  const { now, modes, pick } = useMode(photo);
  return (
    <fieldset
      aria-label={t('What it does')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      {modes.map(({ mode, name }) => (
        <BarChip
          key={mode}
          data-patch-mode={mode}
          pressed={mode === now}
          onClick={() => pick(mode)}
          className="min-w-0 flex-1"
        >
          {name}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** The same on a phone's row: what it does now, and the others in a menu. */
export function ModeMenu({ photo }: { photo: Photo }) {
  const t = useT();
  const { now, modes, pick } = useMode(photo);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            data-patch-modes
            aria-label={t('What it does')}
            className="h-11 shrink-0 gap-1 px-2"
          />
        }
      >
        <span className="whitespace-nowrap">
          {modes.find(({ mode }) => mode === now)?.name}
        </span>
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuRadioGroup
          value={now}
          onValueChange={(next) => pick(next as PatchMode)}
        >
          {modes.map(({ mode, name }) => (
            <DropdownMenuRadioItem
              key={mode}
              value={mode}
              data-patch-mode={mode}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A size's place on its slider: as it was in the middle, ten times that at the end, a tenth at the start. */
const toSize = (size: number) => (Math.log10(size) - 1) / 2;
const fromSize = (at: number) => Math.round(10 ** (1 + 2 * at));

const degrees = (value: number) => Math.round(value * 10) / 10;

/** How what is put down is: its size, its turn, mirrored. */
function PutLines({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const [sizeId, turnId] = [useId(), useId()];
  const put = putOf(step, photo);
  const size = Math.abs(put.scaleX);
  const set = (next: Partial<Put>, key?: string) => {
    const now = { ...put, ...next };
    const { scaleX, scaleY, turn } = now;
    movePatchTo(photo.id, step.id, shareOf(now.by, photo), {
      as: { scaleX, scaleY, turn },
      key: key && `${key} ${step.id}`,
    });
  };
  const sized = (next: number) => {
    const by = next / size;
    const most = (value: number) =>
      Math.sign(value) *
      Math.min(SIZES.most, Math.max(SIZES.least, Math.abs(value * by)));
    set({ scaleX: most(put.scaleX), scaleY: most(put.scaleY) }, 'lift size');
  };
  return (
    <div className="grid grid-cols-1">
      <ValueLine
        id={sizeId}
        name={t('Size')}
        value={Math.round(size)}
        unit="%"
        least={SIZES.least}
        most={SIZES.most}
        toSlider={toSize}
        fromSlider={fromSize}
        onChange={sized}
      />
      <ValueLine
        id={turnId}
        name={t('Angle')}
        value={degrees(put.turn)}
        unit="°"
        least={-180}
        most={180}
        both
        toSlider={(turn) => turn / 180}
        fromSlider={(at) => Math.round(at * 180)}
        onChange={(turn) => set({ turn }, 'lift turn')}
      />
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {t('Flip')}
        </span>
        <span className="flex gap-1">
          <BarTile
            data-lift-flip="across"
            label={t('Flip horizontally')}
            onClick={() => set(flipped(put, true))}
            icon={<MIRRORED.across className={ICON} />}
            className="pointer-coarse:size-11"
          />
          <BarTile
            data-lift-flip="down"
            label={t('Flip vertically')}
            onClick={() => set(flipped(put, false))}
            icon={<MIRRORED.down className={ICON} />}
            className="pointer-coarse:size-11"
          />
        </span>
      </div>
    </div>
  );
}

const BY: { fill: EraseBy; name: string }[] = [
  { fill: 'model', name: msg('Remove model') },
  { fill: 'texture', name: msg('From around') },
];

/** What fills where it was, and how much more round that. */
function LeftLines({
  photo,
  step,
  area,
}: {
  photo: Photo;
  step: Step | null;
  area: Area;
}) {
  const t = useT();
  const { id } = photo;
  const next = useFillBy(id);
  useNextLift();
  const layer = step && selectedLayer(photo, step);
  const now = layer ? layer.values.fill : next;
  const fillBy = async (fill: EraseBy) => {
    if (!layer) {
      if (fill === 'texture') fillAround(id);
      else setFillBy(id, fill);
      return;
    }
    if (fill === now) return;
    if (fill === 'texture') {
      stopFinding();
      layer.set({ fill });
    } else if (await modelsHere(itemsOf('erase'))) layer.set({ fill });
    else void withThing(id, 'erase', () => layer.set({ fill }));
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      <fieldset
        aria-label={t('Fill where it was')}
        className="m-0 flex min-w-0 gap-1 border-0 p-0"
      >
        {BY.map(({ fill, name }) => (
          <BarChip
            key={fill}
            data-lift-fill={fill}
            pressed={fill === now}
            onClick={() => void fillBy(fill)}
            className="min-w-0 flex-1"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <ThingCard
        photoId={id}
        things={['erase']}
        without={{
          name: t('From around'),
          onPress: () => void fillBy('texture'),
        }}
      />
      <MarginLine
        photo={photo}
        name={t('Fill past the edge')}
        value={spareOf({ step, area })}
        onChange={(spare) =>
          layer ? layer.set({ spare }) : useNextLift.setState({ spare })
        }
      />
    </div>
  );
}

/** All there is to say of what is moved or copied: how it is put down, its light, and what is left where it was. */
export function LiftLines({
  photo,
  step,
  area,
}: {
  photo: Photo;
  step: Step | null;
  area: Area | null;
}) {
  const t = useT();
  const id = useId();
  const next = useMoving((s) => s.mode);
  useNextLift();
  if (!area) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      {step ? <PutLines photo={photo} step={step} /> : null}
      <ValueLine
        id={id}
        name={t('Match light')}
        value={Math.round(matchOf({ step, area }))}
        unit="%"
        least={0}
        most={100}
        toSlider={(match) => match / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(match) =>
          step
            ? selectedLayer(photo, step).set({ adapt: 'heal', match })
            : useNextLift.setState({ match })
        }
      />
      {modeOf(step, next) === 'move' ? (
        <LeftLines photo={photo} step={step} area={area} />
      ) : null}
    </div>
  );
}
