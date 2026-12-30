'use client';

import { type Step, updateStepValues } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { defaultValues, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  CircleIcon,
  FrameIcon,
  type LucideIcon,
  RectangleVerticalIcon,
  SquareIcon,
  SquareRoundCornerIcon,
} from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { BarChip } from '../../../shared/ui/glass';

type Look = {
  id: string;
  name: string;
  icon: LucideIcon;
  /** What the look is made of; the color stays. */
  values: Record<string, unknown>;
};

const PLAIN = { mode: 'even', bottom: 0, radius: 0 };

/** Borders people reach for; each is a start for the values under them. */
const LOOKS: readonly Look[] = [
  {
    id: 'even',
    name: msg('Even border'),
    icon: FrameIcon,
    values: { ...PLAIN, size: 5 },
  },
  {
    id: 'instant',
    name: msg('Instant photo'),
    icon: RectangleVerticalIcon,
    values: { ...PLAIN, size: 5, bottom: 14 },
  },
  {
    id: 'rounded',
    name: msg('Rounded corners'),
    icon: SquareRoundCornerIcon,
    values: { ...PLAIN, size: 0, radius: 8 },
  },
  {
    id: 'square',
    name: msg('Into a square'),
    icon: SquareIcon,
    values: { ...PLAIN, mode: 'aspect', aspect: '1:1' },
  },
  {
    id: 'round',
    name: msg('Round'),
    icon: CircleIcon,
    values: { ...PLAIN, size: 0, radius: 50 },
  },
];

/** What a border starts from, over its values. */
function BorderPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = getTool(step.toolId);
  const now = { ...(tool && defaultValues(tool)), ...step.values };
  return (
    <div
      role="toolbar"
      aria-label={t('Border')}
      className="flex flex-wrap gap-1"
    >
      {LOOKS.map(({ id, name, icon: Icon, values }) => (
        <BarChip
          key={id}
          pressed={Object.entries(values).every(([key, value]) =>
            sameData(now[key], value),
          )}
          onClick={() =>
            usePhotoStore
              .getState()
              .edit(photo.id, (doc) =>
                updateStepValues(doc, step.id, { ...step.values, ...values }),
              )
          }
        >
          <Icon className="size-4" />
          {t(name)}
        </BarChip>
      ))}
    </div>
  );
}

export const borderPart: OwnPart = {
  id: 'border',
  when: (step) => step.toolId === 'layer:border',
  Part: BorderPart,
};
