'use client';

import type { StraightenWay } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import {
  AlignHorizontalJustifyCenterIcon,
  AlignVerticalJustifyCenterIcon,
  Grid2x2Icon,
  type LucideIcon,
  Trash2Icon,
} from 'lucide-react';

import { canPaint, useRetouchOn } from '../../../shared/model/stage/aim';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ToolMenu } from '../../../shared/ui/tool-switch';
import { bentLayer, putBent, straightenPlanes } from '../model/bent';
import {
  type PlanePhase,
  planesHand,
  planesIn,
  planeValues,
  setPlanesHand,
  usePlanesHand,
  withoutPlane,
} from '../model/planes';
import { PLANES } from '../model/settings';
import {
  Head,
  ICON,
  RESHAPING,
  RowMore,
  TakeAllBack,
  usePhotoOf,
} from './parts';

const ABOUT = [
  msg(
    'Lay a plane along each wall: drag from corner to corner, then put its corners on the wall’s. Two that meet share a side.',
  ),
  msg('Then move the corners: each wall turns as if seen from elsewhere.'),
];

const PHASES: { phase: PlanePhase; name: string }[] = [
  { phase: 'lay', name: msg('Lay planes') },
  { phase: 'move', name: msg('Move corners') },
];

const WAYS: { way: StraightenWay; name: string; icon: LucideIcon }[] = [
  {
    way: 'vertical',
    name: msg('Stand upright'),
    icon: AlignHorizontalJustifyCenterIcon,
  },
  {
    way: 'horizontal',
    name: msg('Lay level'),
    icon: AlignVerticalJustifyCenterIcon,
  },
  { way: 'both', name: msg('Both'), icon: Grid2x2Icon },
];

function usePlanes(photo: Photo) {
  const on = useRetouchOn(photo);
  const step = bentLayer(photo, 'perspective-warp', on);
  const { phase, picked } = usePlanesHand((s) => planesHand(s, photo.id));
  const planes = planesIn(step);
  const some = planes.laid.length > 0;
  return {
    step,
    phase,
    some,
    picked: picked !== null && planes.laid[picked] ? picked : null,
    take: (next: PlanePhase) => setPlanesHand(photo.id, { phase: next }),
    straighten: (way: StraightenWay) => {
      if (!step || !some || !canPaint(photo.id)) return;
      setPlanesHand(photo.id, { phase: 'move' });
      straightenPlanes(photo.id, step.id, way);
    },
    remove: () => {
      if (picked === null || !canPaint(photo.id)) return;
      setPlanesHand(photo.id, { picked: null });
      putBent(
        photo.id,
        'perspective-warp',
        planeValues(withoutPlane(planes, picked)),
        'Remove a plane',
      );
    },
  };
}

function Phases({ photo, className }: { photo: Photo; className?: string }) {
  const t = useT();
  const { phase, some, take } = usePlanes(photo);
  return (
    <fieldset
      aria-label={t('What a drag does')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      {PHASES.map(({ phase: each, name }) => (
        <BarChip
          key={each}
          data-planes-phase={each}
          pressed={phase === each}
          disabled={each === 'move' && !some}
          onClick={() => take(each)}
          className={className}
        >
          {t(name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** The options of the planes, in the column. */
export function PlanesOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Options photo={photo} /> : null;
}

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const { step, some, picked, straighten, remove } = usePlanes(photo);
  return (
    <div className="grid grid-cols-1 gap-3">
      <Head photo={photo} tool={PLANES} about={ABOUT} />
      <Phases photo={photo} className="min-w-0 flex-1 px-1.5" />
      <fieldset
        aria-label={t('Straighten')}
        className="m-0 grid min-w-0 grid-cols-1 gap-1 border-0 p-0"
      >
        {WAYS.map(({ way, name, icon: Icon }) => (
          <BarChip
            key={way}
            data-planes-straighten={way}
            disabled={!some}
            onClick={() => straighten(way)}
            className="justify-start"
          >
            <Icon />
            {t(name, undefined, 'planes')}
          </BarChip>
        ))}
      </fieldset>
      <BarChip
        data-plane-remove
        disabled={picked === null}
        onClick={remove}
        className="justify-self-start"
      >
        <Trash2Icon />
        {t('Take this plane out')}
      </BarChip>
      <TakeAllBack
        photoId={photo.id}
        stepId={step?.id ?? null}
        label="Take back planes"
      />
    </div>
  );
}

/** The same in a phone's row. */
export function PlanesRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? (
    <>
      <ToolMenu photoId={photoId} tool={PLANES} {...RESHAPING} brief />
      <Phases photo={photo} className="h-11 shrink-0 px-2" />
    </>
  ) : null;
}

export function PlanesMore({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <More photo={photo} /> : null;
}

function More({ photo }: { photo: Photo }) {
  const t = useT();
  const { some, picked, straighten, remove } = usePlanes(photo);
  return (
    <RowMore photoId={photo.id}>
      <BarTile
        data-planes-straighten="vertical"
        label={t('Stand upright', undefined, 'planes')}
        disabled={!some}
        onClick={() => straighten('vertical')}
        icon={<AlignHorizontalJustifyCenterIcon className={ICON} />}
        className="shrink-0 pointer-coarse:size-11"
      />
      <BarTile
        data-plane-remove
        label={t('Take this plane out')}
        disabled={picked === null}
        onClick={remove}
        icon={<Trash2Icon className={ICON} />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </RowMore>
  );
}
