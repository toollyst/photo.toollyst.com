'use client';

import { type EraseBy, NEW_FILL, type PatchMode, type Step } from '@photo/doc';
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
import { ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
import { selectedLayer } from '../../../shared/model/layer-values';
import { useMoving } from '../../../shared/model/stage/moving';
import { setFillBy, useFillBy } from '../../../shared/model/tools/area-work';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { MarginLine } from '../../../shared/ui/stage/margin-line';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  detailOf,
  fillAround,
  fringeOf,
  matchOf,
  modeOf,
  putOf,
  spareOf,
  useNextLift,
} from '../model/lift';
import { dropPatch, patchIn, shareOf, usePatches } from '../model/patch';
import { TurnLines } from './turn-lines';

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

/** How what is put down is: its size, its turn, mirrored. */
function PutLines({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { by, scaleX, scaleY, turn } = putOf(step, photo);
  return (
    <TurnLines
      of="lift"
      value={{ width: scaleX, height: scaleY, angle: turn }}
      names={{ size: t('Size'), angle: t('Angle'), flip: t('Flip') }}
      onChange={({ width, height, angle }, slides) =>
        movePatchTo(photo.id, step.id, shareOf(by, photo), {
          as: { scaleX: width, scaleY: height, turn: angle },
          key: slides && `lift ${slides} ${step.id}`,
        })
      }
    />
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
  const detailId = useId();
  const said = useNextLift();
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
      return;
    }
    // As one put down now is.
    const drawn = () => layer.set({ fill, detail: NEW_FILL.detail });
    if (await modelsHere(itemsOf('erase'))) drawn();
    else void withThing(id, 'erase', drawn);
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
        value={spareOf({ step, area }, said)}
        onChange={(spare) =>
          layer ? layer.set({ spare }) : useNextLift.setState({ spare })
        }
      />
      {now === 'model' ? (
        <ShareLine
          id={detailId}
          name={t('Texture from around')}
          value={detailOf({ step, area }, said)}
          onChange={(detail) =>
            layer ? layer.set({ detail }) : useNextLift.setState({ detail })
          }
        />
      ) : null}
    </div>
  );
}

/** A 0–100 of what is moved or copied. */
function ShareLine({
  value,
  ...line
}: {
  id: string;
  name: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <ValueLine
      {...line}
      value={Math.round(value)}
      unit="%"
      least={0}
      most={100}
      toSlider={(share) => share / 100}
      fromSlider={(at) => Math.round(at * 100)}
    />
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
  const [matchId, fringeId] = [useId(), useId()];
  const next = useMoving((s) => s.mode);
  const said = useNextLift();
  if (!area) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      {step ? <PutLines photo={photo} step={step} /> : null}
      <div className="grid grid-cols-1">
        <ShareLine
          id={matchId}
          name={t('Match light')}
          value={matchOf({ step, area }, said)}
          onChange={(match) =>
            step
              ? selectedLayer(photo, step).set({ adapt: 'heal', match })
              : useNextLift.setState({ match })
          }
        />
        <ShareLine
          id={fringeId}
          name={t('Color fringe')}
          value={fringeOf(photo, { step, area }, said)}
          onChange={(maskDecontaminate) =>
            step
              ? selectedLayer(photo, step).set({ maskDecontaminate })
              : useNextLift.setState({ maskDecontaminate })
          }
        />
      </div>
      {modeOf(step, next) === 'move' ? (
        <LeftLines photo={photo} step={step} area={area} />
      ) : null}
    </div>
  );
}
