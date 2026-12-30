'use client';

import { useT } from '@photo/editor';
import { type ReactNode, useId } from 'react';

import { useFrame } from '../../../shared/lib/use-frame';
import { BarChip } from '../../../shared/ui/glass';
import { PaintColors } from '../../../shared/ui/paint-colors';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { BRUSH, changeBrush, useBrushInHand } from '../model/brush';

const setErase = (erase: boolean) => useBrushInHand.setState({ erase });

/** A share, 0–100 %. */
function ShareLine({
  name,
  value,
  least = 0,
  onChange,
}: {
  name: string;
  value: number;
  least?: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <ValueLine
      id={id}
      name={name}
      value={value}
      unit="%"
      least={least}
      most={100}
      toSlider={(share) => share / 100}
      fromSlider={(at) => Math.max(least, Math.round(at * 100))}
      onChange={onChange}
    />
  );
}

/** Whether the brush paints or takes away. */
function PaintOrErase({ children }: { children?: ReactNode }) {
  const t = useT();
  const erase = useBrushInHand((s) => s.erase);
  return (
    <fieldset
      aria-label={t('What the brush does')}
      className="m-0 flex min-w-0 shrink-0 gap-1 border-0 p-0"
    >
      <BarChip pressed={!erase} onClick={() => setErase(false)}>
        {t('Paint')}
      </BarChip>
      <BarChip pressed={erase} onClick={() => setErase(true)}>
        {t('Eraser')}
      </BarChip>
      {children}
    </fieldset>
  );
}

/** The brush's options: its color, and what is changed of it all the time. */
export function BrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const { brush, steady } = useBrushInHand();
  return (
    <div className="grid grid-cols-1 gap-3">
      <PaintOrErase />
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors
          photoId={photoId}
          label={t('Brush color')}
          onPick={() => setErase(false)}
        />
      </div>
      <div className="grid grid-cols-1">
        <BrushSizeLine frame={frame} tool={BRUSH} />
        <ShareLine
          name={t('Softness')}
          value={100 - (brush.hardness ?? 100)}
          onChange={(soft) => changeBrush({ hardness: 100 - soft })}
        />
        <ShareLine
          name={t('Strength', undefined, 'brush')}
          value={brush.opacity ?? 100}
          least={1}
          onChange={(opacity) => changeBrush({ opacity })}
        />
        <ShareLine
          name={t('Flow')}
          value={brush.flow ?? 100}
          least={1}
          onChange={(flow) => changeBrush({ flow })}
        />
        <ShareLine
          name={t('Steady hand')}
          value={steady}
          onChange={(next) => useBrushInHand.setState({ steady: next })}
        />
      </div>
    </div>
  );
}

/** The same in a phone's row: the size stays, the colors slide under a finger. */
export function BrushRow({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  return (
    <>
      <BrushSizeRow frame={frame} tool={BRUSH} />
      <div className="flex h-11 min-w-0 flex-1 items-center overflow-x-auto scrollbar-none">
        <PaintColors
          photoId={photoId}
          label={t('Brush color')}
          onPick={() => setErase(false)}
        />
      </div>
    </>
  );
}
