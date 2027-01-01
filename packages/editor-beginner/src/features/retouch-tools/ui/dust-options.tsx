'use client';

import { DUST as LAYER, type Step, strokesOf } from '@photo/doc';
import { type Photo, toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { BarChip } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import { dust } from '../model/dust';
import { lookForMarks } from '../model/found-marks';
import { DUST } from '../model/settings';
import { Counted, MarksButtons, SensitivityLine } from './marks-parts';
import { usePhotoOf } from './options';
import { ToolMenu, ToolSwitch } from './parts';

/** The options of the tool that heals the sensor's dust together. */
export function DustOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={DUST} />
      <div className="flex min-w-0 items-start gap-1.5">
        <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Soft round specks in a sky or on a wall are healed.')}
        </p>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Press a ring to heal that one, or to have it back. Press a speck that was missed, or draw a circle round it. Pasted on other photos, dust is looked for in each.',
            )}
          </p>
        </HelpTip>
      </div>
      <ThingCard photoId={photoId} things={['dust']} />
      <Counted photo={photo} kind={dust} />
      <SensitivityLine photoId={photoId} kind={dust} />
      <MarksButtons photo={photo} kind={dust} />
    </div>
  );
}

/** The same in a phone's row. */
export function DustRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <ToolMenu photoId={photoId} tool={DUST} />
      <BarChip
        onClick={() => void lookForMarks(dust, photoId)}
        className="h-11 shrink-0 px-2"
      >
        {t('Look again')}
      </BarChip>
    </>
  );
}

/** The layer dust is healed on shows the way back to its tool first. */
export const dustPart: OwnPart = {
  id: 'dust',
  when: ({ toolId, name }) => toolId === 'layer:heal' && name === LAYER,
  Part: function DustPart({ photo, step }: { photo: Photo; step: Step }) {
    const t = useT();
    const Icon = toolOf(DUST)?.icon;
    const count = strokesOf(step).length;
    return (
      <div className="grid grid-cols-1 gap-2">
        <p className="m-0 text-(length:--text-ui) tabular-nums">
          {t('{count} healed', { count })}
        </p>
        <Button
          variant="outline"
          data-dust-again
          onClick={() => pressTool(photo.id, DUST)}
          className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
        >
          {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
          {t('Go on with the dust')}
        </Button>
      </div>
    );
  },
};
