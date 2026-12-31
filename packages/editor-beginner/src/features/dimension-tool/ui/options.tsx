'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { DIMENSION_UNITS } from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { HelpTip } from '@photo/ui-fields';
import {
  MoveHorizontalIcon,
  RadiusIcon,
  RulerDimensionLineIcon,
  TriangleRightIcon,
} from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { DIMENSION } from '../../../shared/model/tools/three-d';
import { BarChip } from '../../../shared/ui/glass';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { Says, type WayOf, Ways } from '../../../shared/ui/ways';
import {
  DIMENSION_TOOL,
  dimensionStep,
  dimensionValues,
  lengthOf,
  type Measuring,
  putTrueLength,
  putUnit,
  useMeasuring,
} from '../model/dimension';

const WAYS: readonly WayOf<Measuring>[] = [
  {
    way: 'linear',
    name: msg('Length'),
    icon: MoveHorizontalIcon,
    says: msg(
      'Drag from one place to the other. Hold ⇧ for level, upright or 45°.',
    ),
  },
  {
    way: 'angular',
    name: msg('Angle'),
    icon: TriangleRightIcon,
    says: msg('Drag from the corner along one side, then press on the other.'),
  },
  {
    way: 'radial',
    name: msg('Radius'),
    icon: RadiusIcon,
    says: msg('Drag from the middle out to the edge.'),
  },
];

const MeasureWays = () => (
  <Ways
    ways={WAYS}
    now={useMeasuring((s) => s.way)}
    onPick={(way) => useMeasuring.setState({ way })}
  />
);

/** How long what it measures is in truth: typed, it sets the scale of all that is measured. */
function TrueLength({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const values = dimensionValues(step);
  if (values.dimension === 'angular') return null;
  const length = lengthOf(photo, step);
  return (
    <div className="flex items-center gap-2 text-(length:--text-ui)">
      <span className="flex min-w-0 flex-1 items-center gap-1 whitespace-nowrap">
        {t('True length')}
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Type how long it is in truth, a door 210 cm high, and everything measured at this scale is right.',
            )}
          </p>
        </HelpTip>
      </span>
      <SettledNumber
        label={t('True length')}
        mark=""
        value={Number(length.toPrecision(5))}
        min={0.0001}
        max={1e9}
        onChange={(next) => putTrueLength(photo.id, step.id, next)}
        className="w-20"
      />
      <Select
        value={String(values.unit)}
        onValueChange={(unit) => putUnit(photo.id, step.id, String(unit))}
      >
        <SelectTrigger
          aria-label={t('Units')}
          className="w-17 shrink-0 pointer-coarse:h-11!"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DIMENSION_UNITS.map((unit) => (
            <SelectItem key={unit} value={unit}>
              {unit}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** What is measured next, and how long the one selected is in truth. */
export function DimensionOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const way = useMeasuring((s) => s.way);
  const step = photo && dimensionStep(photo);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('What is measured')}
        className="flex flex-wrap gap-1"
      >
        <MeasureWays />
      </div>
      <Says>{t(WAYS.find((each) => each.way === way)?.says ?? '')}</Says>
      {photo && step ? <TrueLength photo={photo} step={step} /> : null}
    </div>
  );
}

/** The same in a phone's row. */
export const DimensionRow = () => <MeasureWays />;

/** What a dimension shows first: its true length, and the tool that measures another. */
function DimensionPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-3">
      <TrueLength photo={photo} step={step} />
      <BarChip
        data-measure-another
        onClick={() => pressTool(photo.id, DIMENSION)}
        className="justify-self-start"
      >
        <RulerDimensionLineIcon />
        {t('Measure another')}
      </BarChip>
    </div>
  );
}

export const dimensionPart: OwnPart = {
  id: 'dimension',
  when: ({ toolId }) => toolId === DIMENSION_TOOL,
  Part: DimensionPart,
  omit: ['unit'],
};
