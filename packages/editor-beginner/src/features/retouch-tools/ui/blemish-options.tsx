'use client';

import type { Step } from '@photo/doc';
import { blemishStep, BLEMISHES as LAYER, strokesOf } from '@photo/doc';
import { type Photo, toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import {
  RotateCcwIcon,
  ScanFaceIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { useId } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  leaveBlemishes,
  lookForBlemishes,
  ringsOf,
  setBlemishes,
  useBlemishes,
} from '../model/blemishes';
import { BLEMISHES } from '../model/settings';
import { usePhotoOf } from './options';
import { ToolMenu, ToolSwitch } from './parts';

/** How many are healed, and how many are left as they are. */
function Counted({ photo }: { photo: Photo }) {
  const t = useT();
  const frame = useFrame(photo.id);
  const looked = useBlemishes((s) => s.looked[photo.id]);
  const sensitivity = useBlemishes((s) => s.sensitivity);
  const rings = ringsOf(photo, looked, sensitivity, frame);
  if (!looked && !rings.length) return null;
  const healed = rings.filter(({ on }) => on).length;
  return (
    <p
      role="status"
      data-blemishes-healed={healed}
      className="m-0 text-(length:--text-ui) tabular-nums"
    >
      {t('{healed} healed, {left} left', {
        healed,
        left: rings.length - healed,
      })}
    </p>
  );
}

/** The options of the tool that heals a face's blemishes together. */
export function BlemishOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const photo = usePhotoOf(photoId);
  const { sensitivity, own } = useBlemishes();
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={BLEMISHES} />
      <div className="flex min-w-0 items-start gap-1.5">
        <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Pimples and sores are healed. Moles and freckles stay.')}
        </p>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Press a ring to heal that one, or to have it back. Press the skin for one that was missed, or draw a circle round it.',
            )}
          </p>
        </HelpTip>
      </div>
      <ThingCard photoId={photoId} things={['blemishes']} />
      <Counted photo={photo} />
      <div className="grid grid-cols-1">
        <ValueLine
          id={`${id}-sensitivity`}
          name={t('Sensitivity')}
          value={sensitivity}
          least={0}
          most={100}
          toSlider={(value) => value / 100}
          fromSlider={(at) => Math.round(at * 100)}
          onChange={(next) => setBlemishes(photoId, { sensitivity: next })}
        />
        <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
          <label
            htmlFor={`${id}-own`}
            className="text-(length:--text-ui) whitespace-nowrap"
          >
            {t('Moles and freckles too')}
          </label>
          <Switch
            id={`${id}-own`}
            data-blemishes-own
            checked={own}
            onCheckedChange={(next) => setBlemishes(photoId, { own: next })}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        <BarChip
          data-blemishes-look
          onClick={() => void lookForBlemishes(photoId)}
        >
          <ScanFaceIcon />
          {t('Look again')}
        </BarChip>
        <BarChip
          data-blemishes-off
          disabled={!blemishStep(photo)}
          onClick={() => leaveBlemishes(photoId)}
        >
          <RotateCcwIcon />
          {t('Take all of it back')}
        </BarChip>
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function BlemishRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const own = useBlemishes((s) => s.own);
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={BLEMISHES} />
      <BarChip
        data-blemishes-own
        pressed={own}
        onClick={() => setBlemishes(photoId, { own: !own })}
        className="h-11 shrink-0 px-2"
      >
        {t('Moles and freckles too')}
      </BarChip>
    </>
  );
}

export function BlemishMore({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
}

/** The layer blemishes are healed on shows the way back to its tool first. */
export const blemishPart: OwnPart = {
  id: 'blemishes',
  when: ({ toolId, name }) => toolId === 'layer:heal' && name === LAYER,
  Part: function BlemishPart({ photo, step }: { photo: Photo; step: Step }) {
    const t = useT();
    const Icon = toolOf(BLEMISHES)?.icon;
    const count = strokesOf(step).length;
    return (
      <div className="grid grid-cols-1 gap-2">
        <p className="m-0 text-(length:--text-ui) tabular-nums">
          {t('{count} healed', { count })}
        </p>
        <Button
          variant="outline"
          data-blemishes-again
          onClick={() => pressTool(photo.id, BLEMISHES)}
          className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
        >
          {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
          {t('Go on with the blemishes')}
        </Button>
      </div>
    );
  },
};
