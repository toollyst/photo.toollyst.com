'use client';

import type { EyesOf, Step } from '@photo/doc';
import { msg, type Photo, toolOf, useFinding, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import {
  LoaderCircleIcon,
  RotateCcwIcon,
  ScanFaceIcon,
  SlidersHorizontalIcon,
  Undo2Icon,
} from 'lucide-react';
import { useId } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { openOptions } from '../../../shared/model/column';
import { selectedLayer } from '../../../shared/model/layer-values';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  markFaces,
  removeEye,
  removeEyes,
  setEyes,
  useEyes,
  useRedEye,
} from '../model/red-eye';
import { RED_EYE } from '../model/settings';
import { usePhotoOf } from './options';
import { ToolMenu, ToolSwitch } from './parts';

const KINDS: { kind: EyesOf; name: string }[] = [
  { kind: 'red', name: msg('Person') },
  { kind: 'pet', name: msg('Pet') },
];

/** Whose eyes are pressed: a flash lights them otherwise. */
function Whose({ row = false }: { row?: boolean }) {
  const t = useT();
  const kind = useRedEye((s) => s.kind);
  return (
    <fieldset
      aria-label={t('Whose eyes')}
      className={
        row
          ? 'm-0 flex min-w-fit shrink-0 gap-1 border-0 p-0'
          : 'm-0 flex min-w-0 gap-1 border-0 p-0'
      }
    >
      {KINDS.map((each) => (
        <BarChip
          key={each.kind}
          data-eyes-of={each.kind}
          pressed={each.kind === kind}
          onClick={() => useRedEye.setState({ kind: each.kind, picked: null })}
          className={row ? 'h-11 min-w-11 px-2' : 'min-w-0 flex-1'}
        >
          {t(each.name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** All red eyes of the faces found, by one press. */
function EveryFace({ photo, row = false }: { photo: Photo; row?: boolean }) {
  const t = useT();
  const kind = useRedEye((s) => s.kind);
  const looking = useFinding(
    ({ now }) =>
      now?.photoId === photo.id &&
      now.thing === 'eyes' &&
      now.stage === 'finding',
  );
  // An animal's face isn't found.
  if (kind === 'pet') return null;
  const icon = looking ? (
    <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
  ) : (
    <ScanFaceIcon />
  );
  return (
    <BarChip
      data-eyes-found
      onClick={() => void markFaces(photo.id)}
      className={row ? 'h-11 shrink-0 px-2' : 'justify-center'}
    >
      {icon}
      {row ? t('All faces') : t('Fix the eyes of every face')}
    </BarChip>
  );
}

function Lines({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const next = useRedEye();
  const { step, kind } = useEyes(photo);
  const values = step ? selectedLayer(photo, step).values : next;
  return (
    <div className="grid grid-cols-1">
      {(
        [
          ['pupil', t('Pupil size'), 1],
          ['darken', t('Darken')],
        ] as const
      ).map(([key, name, least = 0]) => (
        <ValueLine
          key={key}
          id={`${id}-${key}`}
          name={name}
          value={Number(values[key])}
          unit="%"
          least={least}
          most={100}
          toSlider={(v) => v / 100}
          fromSlider={(at) => Math.max(least, Math.round(at * 100))}
          onChange={(value) => setEyes(photo, { [key]: value })}
        />
      ))}
      {kind === 'pet' ? (
        <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
          <label
            htmlFor={`${id}-light`}
            className="text-(length:--text-ui) whitespace-nowrap"
          >
            {t('Add catchlight')}
          </label>
          <Switch
            id={`${id}-light`}
            data-eyes-light
            checked={values.catchlight === true}
            onCheckedChange={(catchlight) => setEyes(photo, { catchlight })}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The options of the tool that takes a flash's red out of eyes. */
export function RedEyeOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Options photo={photo} /> : null;
}

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const { step, eyes, index } = useEyes(photo);
  return (
    <div className="grid grid-cols-1 gap-3" data-red-eye-options>
      <ToolSwitch photoId={photo.id} tool={RED_EYE} />
      <div className="flex min-w-0 items-center gap-1.5">
        <p
          role="status"
          data-eyes-said
          className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {eyes.length === 1
            ? t('One eye fixed')
            : eyes.length
              ? t('{count} eyes fixed', { count: eyes.length })
              : t('Press a pupil that shines.')}
        </p>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Press on or beside a pupil: what a flash left in it is found and turned dark. Drag to put a circle round one that isn’t found.',
            )}
          </p>
          <p className="m-0">
            {t('Press its ring and Delete to take one off.')}
          </p>
        </HelpTip>
      </div>
      <Whose />
      <EveryFace photo={photo} />
      <ThingCard photoId={photo.id} things={['eyes']} />
      <Lines photo={photo} />
      <div className="flex min-w-0 flex-wrap gap-1.5">
        <BarChip
          data-eye-off
          disabled={index === null}
          onClick={() => removeEye(photo.id)}
        >
          <Undo2Icon />
          {t('Take off this eye')}
        </BarChip>
        <BarChip
          data-eyes-off
          disabled={!step}
          onClick={() => step && removeEyes(photo.id, step.id)}
        >
          <RotateCcwIcon />
          {t('Take all of it back')}
        </BarChip>
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function RedEyeRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={RED_EYE} />
      <Whose row />
      <EveryFace photo={photo} row />
    </>
  );
}

export function RedEyeMore({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const off = photo ? <EyeOff photo={photo} /> : null;
  return (
    <>
      {off}
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photoId)}
        icon={<SlidersHorizontalIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}

/** Beside Done, while an eye is picked: takes it off. */
function EyeOff({ photo }: { photo: Photo }) {
  const t = useT();
  const { index } = useEyes(photo);
  return (
    <BarTile
      data-eye-off
      label={t('Take off this eye')}
      disabled={index === null}
      onClick={() => removeEye(photo.id)}
      icon={<Undo2Icon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
}

/** The layer of red eyes shows the way back to its tool first. */
export const redEyePart: OwnPart = {
  id: 'red-eye',
  when: ({ toolId }) => toolId === 'layer:red-eye',
  // Pressed on the photo, not set.
  omit: ['eyes'],
  Part: function RedEyePart({ photo }: { photo: Photo; step: Step }) {
    const t = useT();
    const Icon = toolOf(RED_EYE)?.icon;
    return (
      <Button
        variant="outline"
        data-red-eye-again
        onClick={() => pressTool(photo.id, RED_EYE)}
        className="mt-1 h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
      >
        {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
        {t('Go on with the eyes')}
      </Button>
    );
  },
};
