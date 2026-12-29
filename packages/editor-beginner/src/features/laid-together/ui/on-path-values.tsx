'use client';

import {
  changeOnPath,
  type ObjectsOnPath,
  type OnPathOptions,
  releaseFromPath,
} from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import {
  AlignVerticalJustifyCenterIcon,
  AlignVerticalJustifyEndIcon,
  AlignVerticalJustifyStartIcon,
  UnlinkIcon,
} from 'lucide-react';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { type WayOf, Ways } from '../../../shared/ui/ways';

const SIDES: readonly WayOf<ObjectsOnPath['align']>[] = [
  {
    way: 'bottom',
    name: msg('Standing on it'),
    icon: AlignVerticalJustifyEndIcon,
    says: '',
  },
  {
    way: 'center',
    name: msg('Its middle on it'),
    icon: AlignVerticalJustifyCenterIcon,
    says: '',
  },
  {
    way: 'top',
    name: msg('Hanging from it'),
    icon: AlignVerticalJustifyStartIcon,
    says: '',
  },
];

/** Where the first is on the line, how each sits on it, and letting go of it. */
export function OnPathValues({
  photo,
  on,
}: {
  photo: Photo;
  on: ObjectsOnPath;
}) {
  const t = useT();
  const id = useId();
  const change = (to: OnPathOptions, { live = false } = {}) =>
    usePhotoStore.getState().edit(photo.id, (now) => {
      const made = changeOnPath(now, on.id, to);
      return made && (live ? { ...made, live, key: `on-path:${on.id}` } : made);
    });
  return (
    <>
      <ValueLine
        id={`${id}-start`}
        name={t('Starts at')}
        unit="%"
        value={on.start}
        least={0}
        most={100}
        toSlider={(start) => start / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(start) => change({ start }, { live: true })}
      />
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-turn`}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Turned with the line')}
        </label>
        <Switch
          id={`${id}-turn`}
          checked={on.rotate}
          onCheckedChange={(rotate) => change({ rotate })}
        />
      </div>
      <div
        role="toolbar"
        aria-label={t('How each is on the line')}
        className="flex flex-wrap gap-1"
      >
        <Ways
          ways={SIDES}
          now={on.align}
          onPick={(align) => change({ align })}
        />
      </div>
      <div className="flex">
        <BarChip
          data-off-path
          onClick={() =>
            usePhotoStore
              .getState()
              .edit(photo.id, (now) => releaseFromPath(now, on.id))
          }
        >
          <UnlinkIcon className="size-4" />
          {t('Let go of the line')}
        </BarChip>
      </div>
    </>
  );
}
