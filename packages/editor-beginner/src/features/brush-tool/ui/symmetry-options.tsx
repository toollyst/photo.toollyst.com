'use client';

import { useT } from '@photo/editor';
import {
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  SYMMETRY_KINDS,
  type SymmetryKind,
} from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { IconButton } from '@photo/ui-fields';
import { LocateFixedIcon } from 'lucide-react';
import { useId } from 'react';

import { ValueLine } from '../../../shared/ui/px-slider';
import {
  FIRST_SYMMETRY,
  hasSegments,
  hasSize,
  SYMMETRY_NAMES,
  turned,
  useSymmetry,
} from '../model/symmetry';

/** Whether strokes are painted again across something, and across what. */
export function SymmetryOptions() {
  const t = useT();
  const id = useId();
  const { kind, x, y, angle, segments, size } = useSymmetry();
  const moved = x !== 0.5 || y !== 0.5 || angle !== 0;
  return (
    <div className="grid grid-cols-1">
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <span className="mr-auto text-(length:--text-ui) whitespace-nowrap">
          {t('Symmetry')}
        </span>
        {kind !== 'none' ? (
          <IconButton
            label={t('Back to the middle, not turned')}
            icon={<LocateFixedIcon className="size-4" />}
            disabled={!moved}
            onClick={() => {
              const { x, y, angle } = FIRST_SYMMETRY;
              useSymmetry.setState({ x, y, angle });
            }}
            className="shrink-0 pointer-coarse:size-11"
          />
        ) : null}
        <Select
          items={SYMMETRY_KINDS.map((value) => ({
            value,
            label: t(SYMMETRY_NAMES[value], undefined, 'symmetry'),
          }))}
          value={kind}
          onValueChange={(next) =>
            useSymmetry.setState({ kind: next as SymmetryKind })
          }
        >
          <SelectTrigger
            aria-label={t('Symmetry')}
            className="h-8! w-40 min-w-0 shrink pointer-coarse:h-11!"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SYMMETRY_KINDS.map((value) => (
              <SelectItem key={value} value={value}>
                {t(SYMMETRY_NAMES[value], undefined, 'symmetry')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {hasSegments(kind) ? (
        <ValueLine
          id={`${id}-segments`}
          name={t('Parts')}
          value={segments}
          least={MIN_SEGMENTS}
          most={MAX_SEGMENTS}
          toSlider={(n) => (n - MIN_SEGMENTS) / (MAX_SEGMENTS - MIN_SEGMENTS)}
          fromSlider={(at) =>
            Math.round(MIN_SEGMENTS + at * (MAX_SEGMENTS - MIN_SEGMENTS))
          }
          onChange={(next) => useSymmetry.setState({ segments: next })}
        />
      ) : null}
      {hasSize(kind) ? (
        <ValueLine
          id={`${id}-size`}
          name={t('Size')}
          value={Math.round(size * 100)}
          unit="%"
          least={1}
          most={300}
          toSlider={(value) => value / 150}
          fromSlider={(at) => Math.max(1, Math.round(at * 150))}
          onChange={(next) => useSymmetry.setState({ size: next / 100 })}
        />
      ) : null}
      {kind === 'none' ? null : (
        <ValueLine
          id={`${id}-angle`}
          name={t('Angle')}
          value={angle}
          unit="°"
          least={-180}
          most={180}
          both
          toSlider={(value) => value / 180}
          fromSlider={(at) => Math.round(at * 180)}
          onChange={(next) => useSymmetry.setState({ angle: turned(next) })}
        />
      )}
    </div>
  );
}
