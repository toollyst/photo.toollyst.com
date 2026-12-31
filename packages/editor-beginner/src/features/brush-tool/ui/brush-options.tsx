'use client';

import { usePhotoStore, useT } from '@photo/editor';
import { stableStringify } from '@photo/engine';
import { ChevronRightIcon, SlidersHorizontalIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { PaintColors } from '../../../shared/ui/color/paint-colors';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { InsideSwitch } from '../../../shared/ui/inside-switch';
import { LikeOptions } from '../../../shared/ui/like-options';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import {
  BRUSH,
  changeBrush,
  useBrushInHand,
  useBrushScreen,
} from '../model/brush';
import { BrushEditor, useBrushName } from './brush-editor';
import { BrushList } from './brush-list';
import { StrokePicture } from './brush-tile';
import { SymmetryOptions } from './symmetry-options';

const show = (screen: 'brush' | 'list' | 'edit') =>
  useBrushScreen.setState({ screen });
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
        {t('Paint', undefined, 'what a brush does')}
      </BarChip>
      <BarChip pressed={erase} onClick={() => setErase(true)}>
        {t('Eraser')}
      </BarChip>
      {children}
    </fieldset>
  );
}

/** The brush in hand by what it paints: pressed, all there are are there to pick from. */
function InHand({
  photoId,
  onList,
  onEdit,
}: {
  photoId: string;
  onList: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const { brush, files } = useBrushInHand();
  const name = useBrushName(photoId);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        data-brush-in-hand
        aria-label={t('{name}: pick another brush', { name })}
        onClick={onList}
        className="flex min-h-13 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left ring-1 ring-border outline-none ring-inset hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <StrokePicture
          load={async () => ({ brush, files })}
          of={stableStringify(brush)}
          className="w-24 shrink-0"
        />
        <span className="min-w-0 flex-1 text-(length:--text-ui) [overflow-wrap:anywhere]">
          {name}
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <BarTile
        label={t('Change this brush')}
        icon={<SlidersHorizontalIcon className="size-4" />}
        onClick={onEdit}
        className="shrink-0 pointer-coarse:size-11"
      />
    </div>
  );
}

/** The brush's options: its color, and what is changed of it all the time. */
export function BrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const { brush, erase, steady } = useBrushInHand();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const screen = useBrushScreen((s) => s.screen);
  const back = () => show('brush');
  if (screen === 'list') return <BrushList photoId={photoId} onBack={back} />;
  if (screen === 'edit') return <BrushEditor photoId={photoId} onBack={back} />;
  return (
    <div className="grid grid-cols-1 gap-3">
      <InHand
        photoId={photoId}
        onList={() => show('list')}
        onEdit={() => show('edit')}
      />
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
      {brush.mixer && !erase ? null : <LikeOptions tool="brush" />}
      <SymmetryOptions />
      {photo ? <InsideSwitch photo={photo} /> : null}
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
