'use client';

import { ResetButton, useT } from '@photo/editor';
import { NumberInput } from '@photo/ui-fields';
import { useRef } from 'react';

import { useSeen } from '../../lib/use/use-seen';
import type { LayerValues } from '../../model/layer-values';
import { useLevels } from '../../model/stage/counting';
import { type Handle, HandleNumbers, HandleTrack } from '../stage/handle-track';
import { BrightnessHistogram } from './histogram';

const [LEAST, MOST] = [1, 255];

/** Threshold, as in Photoshop: the level that parts black from white, under how bright what comes into it is. */
export function ThresholdEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const seen = useSeen(box);
  const counts = useLevels(of.photoId, of.into, { on: seen });
  const level = Number(of.values.level);
  const put = (to: number) =>
    of.set({ level: Math.min(MOST, Math.max(LEAST, Math.round(to))) });
  const handle: Handle = {
    key: 'level',
    label: t('Level'),
    at: level / 255,
    value: level,
    ends: [LEAST, MOST],
    fill: 'fill-muted-foreground',
    onDrag: (at) => put(at * 255),
    onStep: (by) => put(level + by),
  };
  return (
    <div data-threshold className="grid grid-cols-1 gap-1.5">
      <div>
        <div
          ref={box}
          className="relative h-20 overflow-hidden rounded-lg border bg-muted/40"
        >
          {counts ? (
            <BrightnessHistogram luma={counts.luma} shown={counts.shown} />
          ) : null}
        </div>
        <HandleTrack handles={[handle]} />
      </div>
      <HandleNumbers
        reset={
          of.changed('level') ? (
            <ResetButton
              label={t(
                'Reset {name}',
                { name: t('Level').toLowerCase() },
                'setting',
              )}
              onClick={() => of.reset(['level'])}
            />
          ) : null
        }
      >
        <NumberInput
          label={t('Level')}
          value={level}
          min={LEAST}
          max={MOST}
          onChange={put}
          className="pointer-coarse:[&_input]:h-11"
        />
      </HandleNumbers>
    </div>
  );
}
