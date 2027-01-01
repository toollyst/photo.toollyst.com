'use client';

import { HexInput, SettingRows, useHeldTool, useT } from '@photo/editor';
import { PipetteIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LayerValues } from '../../model/layer-values';
import {
  POINT_COLOR_TOOL,
  POINT_PICK,
  togglePointPick,
  useColorView,
} from '../../model/stage/color-view';
import { REACH_SLIDER } from '../../model/value-press';
import { LayerRow } from '../layer-row';
import { ReachButton } from '../reach-button';

/** The values of Point color this shows, for a form beside it to leave out. */
export const POINT_SHOWN: readonly string[] = [
  'color',
  'hue',
  'saturation',
  'lightness',
  'variance',
  'range',
];

/**
 * One picked color: the color itself, picked again on the photo by its cell
 * or typed, and how it and those near it are moved. `step`: the layer it is
 * on. `aside`: what else is done with it.
 */
export function PointEditor({
  of,
  step,
  aside,
}: {
  of: LayerValues;
  step: string;
  aside?: ReactNode;
}) {
  const t = useT();
  const held = useHeldTool(of.photoId) === POINT_PICK;
  const again = useColorView((s) => s.again) === step;
  const color = String(of.values.color);
  return (
    <div data-point={step} className="grid grid-cols-1 gap-2.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={t('Pick this color again on the photo')}
          title={t('Pick this color again on the photo')}
          aria-pressed={held && again}
          onClick={() => togglePointPick(of.photoId, step)}
          style={{ background: color }}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:shadow-[0_0_0_2px_var(--sidebar),0_0_0_3.5px_var(--brand)] pointer-coarse:size-11"
        >
          <PipetteIcon
            aria-hidden="true"
            className="size-3.5 text-white drop-shadow-[0_0_1px_black]"
          />
        </button>
        <HexInput
          label={t('{name} hex', { name: t('Color') })}
          value={color}
          onChange={(next) => of.set({ color: next })}
          className="pointer-coarse:h-11"
        />
        <ReachButton of={of} tool={POINT_COLOR_TOOL} />
        {aside}
      </div>
      <SettingRows inset>
        {POINT_SHOWN.slice(1).map((key) => (
          <div
            key={`${step} ${key}`}
            {...(key === 'range' ? REACH_SLIDER : {})}
            className="col-span-2 grid grid-cols-subgrid"
          >
            <LayerRow of={of} toolId={POINT_COLOR_TOOL} field={key} />
          </div>
        ))}
      </SettingRows>
    </div>
  );
}
