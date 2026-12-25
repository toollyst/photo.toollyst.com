'use client';

import {
  BRUSH_KEYS,
  type Photo,
  setBrush,
  useBrush,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Slider } from '@photo/ui/components/slider';
import { HelpTip } from '@photo/ui-fields';
import {
  BrushIcon,
  ChevronDownIcon,
  EraserIcon,
  HistoryIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { useId } from 'react';

import { noBeforeWords } from '../../../shared/lib/no-before-words';
import { openOptions, showHistory } from '../../../shared/model/column';
import { momentWords } from '../../../shared/model/moments';
import { BrushSize, BrushSlider } from '../../../shared/ui/brush-size';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { MomentItems } from '../../../shared/ui/moment-menu';
import { usePainted } from '../lib/use-pictures';
import { HISTORY_BRUSH, paintFrom, useHistoryBrush } from '../model/paint';

const usePhoto = (photoId: string) => usePhotoStore((s) => s.photos[photoId]);

/** What is painted back, picked from the photo's moments: its name, or on a phone's row the mark alone. */
function PaintedFrom({
  photo,
  brief = false,
}: {
  photo: Photo;
  brief?: boolean;
}) {
  const t = useT();
  const { moment } = usePainted(photo);
  const name = momentWords(photo, moment, t);
  const label = t('Painted from: {name}', { name });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          brief ? (
            <BarChip
              aria-label={label}
              title={name}
              className="h-9 shrink-0 px-2 pointer-coarse:h-11 pointer-coarse:min-w-11"
            />
          ) : (
            <Button
              variant="outline"
              aria-label={label}
              className="h-auto min-h-9 w-full justify-start gap-2 rounded-xl px-3 py-1.5 text-left text-(length:--text-ui) font-normal whitespace-normal pointer-coarse:min-h-11"
            />
          )
        }
      >
        <HistoryIcon className="size-4 shrink-0 text-muted-foreground" />
        {brief ? null : (
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {name}
          </span>
        )}
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[min(24rem,60vh)] w-64 max-w-[90vw]"
      >
        <MomentItems
          photo={photo}
          moment={moment}
          onPick={(picked) => paintFrom(photo.id, picked)}
          onHistory={showHistory}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Paint, or take back what was painted. */
function Ways() {
  const t = useT();
  const { erase } = useBrush(HISTORY_BRUSH);
  return (
    <fieldset
      aria-label={t('What it paints')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      <BarChip
        pressed={!erase}
        onClick={() => setBrush(HISTORY_BRUSH, { erase: false })}
      >
        <BrushIcon />
        {t('Paint back')}
      </BarChip>
      <BarChip
        pressed={erase}
        onClick={() => setBrush(HISTORY_BRUSH, { erase: true })}
      >
        <EraserIcon />
        {t('Erase')}
      </BarChip>
    </fieldset>
  );
}

function Softness() {
  const t = useT();
  const id = useId();
  const soft = useHistoryBrush((s) => s.soft);
  return (
    <div className="grid grid-cols-1 gap-2">
      <span id={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t('Soft edge')}
      </span>
      <Slider
        aria-labelledby={id}
        min={0}
        max={100}
        value={[soft]}
        onValueChange={(next) =>
          useHistoryBrush.setState({
            soft: Array.isArray(next) ? next[0] : Number(next),
          })
        }
      />
    </div>
  );
}

/** What there is to know of the picture painted from: why there is none, or what it lacks. */
function Note({ photo }: { photo: Photo }) {
  const t = useT();
  const { painted } = usePainted(photo);
  const failed = useHistoryBrush((s) => s.failed[photo.id]);
  const why = painted && 'why' in painted ? painted.why : failed;
  const said = why
    ? noBeforeWords(why, t)
    : painted && 'plan' in painted && painted.smoothed
      ? t(
          'What a model drew as the photo was enlarged isn’t in what is painted.',
        )
      : null;
  return said ? (
    <p
      role="status"
      data-painted-note
      className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
    >
      {said}
    </p>
  ) : null;
}

/** The history brush's options: the moment painted from, paint or erase, its size and how soft it is. */
export function HistoryBrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhoto(photoId);
  const swap = useKeyLabels()(BRUSH_KEYS.swap.id);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-(length:--text-ui) whitespace-nowrap">
            {t('Painted from')}
          </span>
          <HelpTip label={t('How the history brush works')}>
            <p className="m-0">
              {t(
                'Paint where the photo should be as it was then. It goes on a layer of its own, so hiding that shows the photo as it is.',
              )}
            </p>
            {swap ? (
              <p className="m-0">
                {t('{key} swaps paint and erase.', { key: swap })}
              </p>
            ) : null}
          </HelpTip>
        </div>
        <PaintedFrom photo={photo} />
        <Note photo={photo} />
      </div>
      <Ways />
      <BrushSize tool={HISTORY_BRUSH} id={`${photoId}-history-brush`} />
      <Softness />
    </div>
  );
}

/** The same in a phone's row, what is set less often in a sheet. */
export function HistoryBrushRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhoto(photoId);
  const { erase } = useBrush(HISTORY_BRUSH);
  if (!photo) return null;
  return (
    <>
      <PaintedFrom photo={photo} brief />
      <BrushSlider tool={HISTORY_BRUSH} className="min-w-14 flex-1" />
      <BarTile
        label={t('Erase')}
        pressed={erase}
        onClick={() => setBrush(HISTORY_BRUSH, { erase: !erase })}
        icon={<EraserIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}

/** What stays beside Done: the rest of the options. */
export function HistoryBrushMore({ photoId }: { photoId: string }) {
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
