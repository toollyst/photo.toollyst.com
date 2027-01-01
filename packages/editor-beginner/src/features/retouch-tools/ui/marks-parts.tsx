'use client';

import { type Photo, useT } from '@photo/editor';
import {
  RotateCcwIcon,
  ScanSearchIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { type ComponentType, useId } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import {
  leaveMarks,
  lookForMarks,
  type MarksKind,
  ringsOf,
  setMarks,
  useLooked,
  useSensitivity,
} from '../model/found-marks';

/* What the tools that heal marks together (blemishes, dust) have alike. */

/** How many are healed, and how many are left as they are. */
export function Counted({ photo, kind }: { photo: Photo; kind: MarksKind }) {
  const t = useT();
  const frame = useFrame(photo.id);
  const looked = useLooked(kind, photo.id);
  const sensitivity = useSensitivity(kind);
  const rings = ringsOf(kind, photo, looked, sensitivity, frame);
  if (!looked && !rings.length) return null;
  const healed = rings.filter(({ on }) => on).length;
  return (
    <p
      role="status"
      {...{ [`data-${kind.tool}-healed`]: healed }}
      className="m-0 text-(length:--text-ui) tabular-nums"
    >
      {t('{healed} healed, {left} left', {
        healed,
        left: rings.length - healed,
      })}
    </p>
  );
}

/** How faint a mark is healed. */
export function SensitivityLine({
  photoId,
  kind,
}: {
  photoId: string;
  kind: MarksKind;
}) {
  const t = useT();
  const id = useId();
  const sensitivity = useSensitivity(kind);
  return (
    <ValueLine
      id={`${id}-sensitivity`}
      name={t('Sensitivity')}
      value={sensitivity}
      least={0}
      most={100}
      toSlider={(value) => value / 100}
      fromSlider={(at) => Math.round(at * 100)}
      onChange={(next) => setMarks(kind, photoId, { sensitivity: next })}
    />
  );
}

/** Looks again, and the way back from all of it. */
export function MarksButtons({
  photo,
  kind,
  icon: Icon = ScanSearchIcon,
}: {
  photo: Photo;
  kind: MarksKind;
  icon?: ComponentType;
}) {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      <BarChip
        {...{ [`data-${kind.tool}-look`]: '' }}
        onClick={() => void lookForMarks(kind, photo.id)}
      >
        <Icon />
        {t('Look again')}
      </BarChip>
      <BarChip
        {...{ [`data-${kind.tool}-off`]: '' }}
        disabled={!kind.step(photo)}
        onClick={() => leaveMarks(kind, photo.id)}
      >
        <RotateCcwIcon />
        {t('Take all of it back')}
      </BarChip>
    </div>
  );
}

export function MarksMore({ photoId }: { photoId: string }) {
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
