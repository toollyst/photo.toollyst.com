'use client';

import { useT } from '@photo/editor';
import type { CloneTransform } from '@photo/engine';
import { FlipHorizontal2Icon, FlipVertical2Icon } from 'lucide-react';
import { useId } from 'react';

import { BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { mirrored, SIZES, sizedTo } from '../lib/turned';

const ICON = 'size-4';
/** Named by the line they are mirrored over. */
const MIRRORED = { across: FlipVertical2Icon, down: FlipHorizontal2Icon };

/** A size's place on its slider: as it was in the middle, ten times that at the end, a tenth at the start. */
const toSize = (size: number) => (Math.log10(size) - 1) / 2;
const fromSize = (at: number) => Math.round(10 ** (1 + 2 * at));

const degrees = (value: number) => Math.round(value * 10) / 10;

/** How what is copied or put down lands: how large, how turned, which way round. `of` names it to the tests. */
export function TurnLines({
  of,
  value,
  names,
  onChange,
}: {
  of: 'lift' | 'source';
  value: CloneTransform;
  names: { size: string; angle: string; flip: string };
  /** `slides`: a slider goes on, all of it one undo. */
  onChange: (next: CloneTransform, slides?: 'size' | 'turn') => void;
}) {
  const t = useT();
  const [sizeId, turnId] = [useId(), useId()];
  const flips = [
    { way: 'across', label: t('Flip horizontally'), icon: MIRRORED.across },
    { way: 'down', label: t('Flip vertically'), icon: MIRRORED.down },
  ] as const;
  return (
    <div data-turn-lines={of} className="grid grid-cols-1">
      <ValueLine
        id={sizeId}
        name={names.size}
        value={Math.round(Math.abs(value.width))}
        unit="%"
        least={SIZES.least}
        most={SIZES.most}
        toSlider={toSize}
        fromSlider={fromSize}
        onChange={(size) => onChange(sizedTo(value, size), 'size')}
      />
      <ValueLine
        id={turnId}
        name={names.angle}
        value={degrees(value.angle)}
        unit="°"
        least={-180}
        most={180}
        both
        toSlider={(turn) => turn / 180}
        fromSlider={(at) => Math.round(at * 180)}
        onChange={(angle) => onChange({ ...value, angle }, 'turn')}
      />
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {names.flip}
        </span>
        <span className="flex gap-1">
          {flips.map(({ way, label, icon: Icon }) => (
            <BarTile
              key={way}
              {...{ [`data-${of}-flip`]: way }}
              label={label}
              onClick={() => onChange(mirrored(value, way === 'across'))}
              icon={<Icon className={ICON} />}
              className="pointer-coarse:size-11"
            />
          ))}
        </span>
      </div>
    </div>
  );
}
