'use client';

import {
  BRUSH_KEYS,
  ColorButton,
  layerFrame,
  type Photo,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import { BrushIcon, SlidersHorizontalIcon, Undo2Icon } from 'lucide-react';
import { useId } from 'react';

import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { InsideSwitch } from '../../../shared/ui/inside-switch';
import {
  isPatternColored,
  PatternTiles,
} from '../../../shared/ui/pattern-picker';
import { PenChips } from '../../../shared/ui/pen-chips';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import {
  changedLayer,
  PATTERN_BRUSH,
  setPattern,
  usePattern,
  usePatternBrush,
} from '../model/settings';

const usePhotoOf = (photoId: string) => usePhotoStore((s) => s.photos[photoId]);

/** What the pattern's lines change: the strokes to come, or the layer painted last. */
function Scope({ photo }: { photo: Photo }) {
  const t = useT();
  const scope = usePatternBrush((s) => s.scope);
  const layer = changedLayer(photo, 'this');
  const ofLayer = !!layer && scope === 'this';
  return (
    <fieldset
      aria-label={t('What these change')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      <BarChip
        data-pattern-scope="next"
        pressed={!ofLayer}
        onClick={() => usePatternBrush.setState({ scope: 'next' })}
        className="min-w-0 flex-1"
      >
        {t('Next strokes')}
      </BarChip>
      <BarChip
        data-pattern-scope="this"
        pressed={ofLayer}
        disabled={!layer}
        onClick={() => usePatternBrush.setState({ scope: 'this' })}
        className="min-w-0 flex-1"
      >
        {t('Painted already')}
      </BarChip>
    </fieldset>
  );
}

/** The widest a repeat is dragged to, in % of the photo's shorter side. */
const LARGEST = 100;

/** Which pattern, in which colors, and how large. */
function Pattern({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const pattern = usePattern(photo);
  const set = (next: Record<string, unknown>) => setPattern(photo.id, next);
  return (
    <div className="grid grid-cols-1 gap-2">
      <PatternTiles photo={photo} values={pattern} onPick={set} />
      {isPatternColored(pattern) ? (
        <div className="flex flex-wrap items-center gap-2">
          <ColorButton
            label={t('Pattern color')}
            value={String(pattern.fill)}
            alpha
            onChange={(fill) => set({ fill })}
          />
          <ColorButton
            label={t('Pattern background')}
            value={String(pattern.fillPatternBackground)}
            alpha
            onChange={(fillPatternBackground) => set({ fillPatternBackground })}
          />
        </div>
      ) : null}
      <ValueLine
        id={id}
        name={t('Pattern size')}
        unit="%"
        value={Number(pattern.fillPatternSize)}
        least={0.5}
        most={LARGEST}
        toSlider={(at) => Math.sqrt(at / LARGEST)}
        fromSlider={(at) => Math.round(at * at * LARGEST * 10) / 10}
        onChange={(fillPatternSize) => set({ fillPatternSize })}
      />
    </div>
  );
}

function Aligned() {
  const t = useT();
  const id = useId();
  const aligned = usePatternBrush((s) => s.aligned);
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <span className="flex min-w-0 items-center gap-1">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('One pattern through all')}
        </label>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Strokes apart meet in one pattern. Off, each stroke begins it anew, on a layer of its own.',
            )}
          </p>
        </HelpTip>
      </span>
      <Switch
        id={id}
        data-pattern-aligned
        checked={aligned}
        onCheckedChange={(next) => usePatternBrush.setState({ aligned: next })}
      />
    </div>
  );
}

/** Paints the pattern, or takes back what was painted. */
function PaintOrBack() {
  const t = useT();
  const back = usePatternBrush((s) => s.back);
  const swap = useKeyLabels()(BRUSH_KEYS.swap.id);
  const ways = [
    { to: false, icon: <BrushIcon />, name: t('Paint') },
    { to: true, icon: <Undo2Icon />, name: t('Take back') },
  ];
  return (
    <fieldset
      aria-label={t('What the brush does')}
      aria-description={
        swap ? t('{key} swaps them.', { key: swap }) : undefined
      }
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      {ways.map(({ to, icon, name }) => (
        <BarChip
          key={name}
          data-pattern-way={to ? 'back' : 'paint'}
          pressed={back === to}
          onClick={() => usePatternBrush.setState({ back: to })}
          className="min-w-0 flex-1"
        >
          {icon}
          {name}
        </BarChip>
      ))}
    </fieldset>
  );
}

function Brush({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const now = usePatternBrush();
  const lines = [
    { of: 'soft', name: t('Softness'), least: 0 },
    { of: 'cover', name: t('Strength', undefined, 'brush'), least: 1 },
  ] as const;
  return (
    <div className="grid grid-cols-1">
      <BrushSizeLine frame={layerFrame(photo)} tool={PATTERN_BRUSH} />
      {lines.map(({ of, name, least }) => (
        <ValueLine
          key={of}
          id={`${id}-${of}`}
          name={name}
          value={Math.round(now[of])}
          unit="%"
          least={least}
          most={100}
          toSlider={(at) => at / 100}
          fromSlider={(at) => Math.max(least, Math.round(at * 100))}
          onChange={(value) => usePatternBrush.setState({ [of]: value })}
        />
      ))}
      <PenChips />
    </div>
  );
}

/** The pattern brush's options: the pattern, and how it is painted. */
export function PatternBrushOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <Scope photo={photo} />
      <Pattern photo={photo} />
      <Aligned />
      <Brush photo={photo} />
      <InsideSwitch photo={photo} />
      <PaintOrBack />
    </div>
  );
}

/** The same in a phone's row: how wide, and taking back. */
export function PatternBrushRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const back = usePatternBrush((s) => s.back);
  if (!photo) return null;
  return (
    <>
      <BrushSizeRow frame={layerFrame(photo)} tool={PATTERN_BRUSH} />
      <BarTile
        data-pattern-back
        label={t('Take back')}
        pressed={back}
        onClick={() => usePatternBrush.setState({ back: !back })}
        icon={<Undo2Icon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}

/** What stays beside Done: the rest of the options. */
export function PatternBrushMore({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
}
