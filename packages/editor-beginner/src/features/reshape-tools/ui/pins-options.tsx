'use client';

import { msg, type Photo, useT } from '@photo/editor';
import type { PuppetMode } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon, PinOffIcon } from 'lucide-react';
import { useId } from 'react';

import { canPaint, useRetouchOn } from '../../../shared/model/aim';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ToolMenu } from '../../../shared/ui/tool-switch';
import { bentLayer, putBent } from '../model/bent';
import {
  type PinsHow,
  pickPin,
  pinsHowOf,
  pinsIn,
  pinTurned,
  strokesOfPins,
  usePickedPin,
  usePinsHow,
} from '../model/pins';
import { PINS } from '../model/settings';
import {
  frameOf,
  Head,
  ICON,
  RESHAPING,
  RowMore,
  TakeAllBack,
  usePhotoOf,
} from './parts';

const MODES: { mode: PuppetMode; name: string }[] = [
  { mode: 'rigid', name: msg('Rigid') },
  { mode: 'normal', name: msg('Normal') },
  { mode: 'distort', name: msg('Distort') },
];

const ABOUT = [
  msg(
    'Press to put pins where the picture bends and where it should stay, then drag one of them.',
  ),
  msg('The ring round a pin turns what is under it.'),
];

/** The pins of a photo, the one picked, and how they bend it. */
function usePins(photo: Photo) {
  const on = useRetouchOn(photo);
  const step = bentLayer(photo, 'puppet', on);
  const first = usePinsHow();
  const how = pinsHowOf(step, first);
  const frame = frameOf(photo);
  const pins = pinsIn(step, frame);
  const index = usePickedPin((s) => s[photo.id]);
  const pin = index === undefined ? undefined : pins[index];
  const picked = pin && index !== undefined ? { index, pin } : null;
  return {
    step,
    how,
    pins,
    picked,
    set: (next: Partial<PinsHow>) => {
      usePinsHow.setState(next);
      if (!step || !canPaint(photo.id)) return;
      const [key] = Object.keys(next);
      putBent(photo.id, 'puppet', next, 'Change pins', `pins:${key}`);
    },
    turn: (degrees: number) => {
      if (!picked || !canPaint(photo.id)) return;
      const next = pinTurned(pins, picked.index, degrees, frame);
      putBent(
        photo.id,
        'puppet',
        { pins: strokesOfPins(next, frame) },
        'Turn a pin',
        `pin-turn:${picked.index}`,
      );
    },
    remove: () => {
      if (!picked || !canPaint(photo.id)) return;
      const next = pins.filter((_, i) => i !== picked.index);
      pickPin(photo.id, null);
      putBent(
        photo.id,
        'puppet',
        { pins: strokesOfPins(next, frame) },
        'Remove a pin',
      );
    },
  };
}

/** The options of the pins, in the column. */
export function PinsOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Options photo={photo} /> : null;
}

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const reach = useId();
  const angle = useId();
  const { step, how, picked, set, turn, remove } = usePins(photo);
  return (
    <div className="grid grid-cols-1 gap-3">
      <Head photo={photo} tool={PINS} about={ABOUT} />
      <fieldset
        aria-label={t('Mode')}
        className="m-0 flex min-w-0 gap-1 border-0 p-0"
      >
        {MODES.map(({ mode, name }) => (
          <BarChip
            key={mode}
            data-pins-mode={mode}
            pressed={how.mode === mode}
            onClick={() => set({ mode })}
            className="min-w-0 flex-1 px-1.5"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <div className="grid grid-cols-1">
        <ValueLine
          id={reach}
          name={t('Pin reach')}
          value={Math.round(how.reach * 100)}
          unit="%"
          least={50}
          most={200}
          toSlider={(value) => (value - 50) / 150}
          fromSlider={(at) => Math.round((50 + at * 150) / 10) * 10}
          onChange={(next) => set({ reach: next / 100 })}
        />
        <ValueLine
          id={angle}
          name={t('Pin angle')}
          value={picked ? Math.round(picked.pin.turn) : 0}
          unit="°"
          least={-180}
          most={180}
          both
          disabled={!picked}
          toSlider={(value) => value / 180}
          fromSlider={(at) => Math.round(at * 180)}
          onChange={turn}
        />
      </div>
      <BarChip
        data-pin-remove
        disabled={!picked}
        onClick={remove}
        className="justify-self-start"
      >
        <PinOffIcon />
        {t('Take this pin out')}
      </BarChip>
      <TakeAllBack
        photoId={photo.id}
        stepId={step?.id ?? null}
        label="Take back pins"
      />
    </div>
  );
}

/** The same in a phone's row. */
export function PinsRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Row photo={photo} /> : null;
}

function Row({ photo }: { photo: Photo }) {
  const t = useT();
  const { how, set } = usePins(photo);
  const now = MODES.find(({ mode }) => mode === how.mode) ?? MODES[1];
  return (
    <>
      <ToolMenu photoId={photo.id} tool={PINS} {...RESHAPING} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <BarChip
              data-pins-menu
              aria-label={t('Mode')}
              className="h-11 shrink-0 gap-1 px-2"
            />
          }
        >
          {t(now.name)}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-40">
          <DropdownMenuRadioGroup
            value={how.mode}
            onValueChange={(next) => set({ mode: next as PuppetMode })}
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
    </>
  );
}

export function PinsMore({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <More photo={photo} /> : null;
}

function More({ photo }: { photo: Photo }) {
  const t = useT();
  const { picked, remove } = usePins(photo);
  return (
    <RowMore photoId={photo.id}>
      <BarTile
        data-pin-remove
        label={t('Take this pin out')}
        disabled={!picked}
        onClick={remove}
        icon={<PinOffIcon className={ICON} />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </RowMore>
  );
}
