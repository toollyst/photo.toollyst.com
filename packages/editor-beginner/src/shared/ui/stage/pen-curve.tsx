'use client';

import { CurveGraph, ResetButton, useT } from '@photo/editor';
import { isLinearCurve, LINEAR_POINTS } from '@photo/engine';
import { HelpTip } from '@photo/ui-fields';
import { useEffect, useState } from 'react';

import {
  penCurve,
  setPenCurve,
  usePenCurve,
} from '../../model/tools/pen-curve';

const FLAT = [...LINEAR_POINTS];

/** How a pen's pressing is felt, the same for every brush. */
export function PenCurve() {
  const t = useT();
  const points = usePenCurve((s) => s.points) ?? LINEAR_POINTS;
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    penCurve();
  }, []);
  const rgb = [...points];
  const name = t('How pressing is felt');
  return (
    <div data-pen-curve className="grid grid-cols-1 gap-1.5 pt-1.5">
      <div className="flex min-h-7 items-center gap-1">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {name}
        </span>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Across, how hard the pen is pressed; up, how hard the brush takes it. Lift the middle for a light hand, lower it for a heavy one. It is the same for every brush.',
            )}
          </p>
        </HelpTip>
        {isLinearCurve(rgb) ? null : (
          <span className="relative ml-auto size-6 pointer-coarse:size-11">
            <ResetButton
              label={t('Reset how pressing is felt')}
              onClick={() => {
                setActive(null);
                setPenCurve(LINEAR_POINTS);
              }}
            />
          </span>
        )}
      </div>
      <CurveGraph
        value={{ rgb, red: FLAT, green: FLAT, blue: FLAT }}
        channel="rgb"
        named={name}
        active={active}
        onActive={setActive}
        onChange={(next) => setPenCurve(next.rgb)}
        className="aspect-[2/1]"
      />
    </div>
  );
}
