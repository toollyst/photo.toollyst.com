'use client';

import type { EraseBy } from '@photo/doc';
import {
  dropPieces,
  layerFrame,
  msg,
  type Photo,
  stopFinding,
  usePieces,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import { EraserIcon, RotateCcwIcon } from 'lucide-react';
import { useEffect, useId } from 'react';

import { setFillBy, useFillBy } from '../../../shared/model/tools/area-work';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { InsideSwitch } from '../../../shared/ui/inside-switch';
import { PenChips } from '../../../shared/ui/pen-chips';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { RetouchAimLine } from '../../../shared/ui/stage/aim-line';
import { ThingCard } from '../../../shared/ui/thing-card';
import { eraseGathered } from '../model/erase';
import {
  ERASE,
  gathers,
  setGathers,
  useGathers,
  useRetouch,
} from '../model/settings';
import { usePhotoOf } from './options';
import { PaintOrBack, SpotsLines, ToolMenu, ToolSwitch } from './parts';

const BY: { fill: EraseBy; name: string }[] = [
  { fill: 'model', name: msg('Remove model') },
  { fill: 'texture', name: msg('From around') },
];

/** The most a margin reaches, in % of the photo's shorter side, and how finely the slider goes near none. */
const MOST = 5;
const FINER = 2;

/** How far past a stroke it is filled: as each brush is wide, or so many pixels. */
function MarginLines({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const margin = useRetouch((s) => s.margin);
  const { width, height } = layerFrame(photo);
  const pixel = 100 / Math.min(width, height);
  const most = Math.max(1, Math.round(MOST / pixel));
  const set = (next: typeof margin) => useRetouch.setState({ margin: next });
  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {t('Reach past the edge')}
        </span>
        <BarChip
          data-erase-margin="brush"
          pressed={margin === 'brush'}
          onClick={() => set(margin === 'brush' ? 1.2 : 'brush')}
          className="h-7 px-2"
        >
          {t('As wide as each brush')}
        </BarChip>
      </div>
      {margin === 'brush' ? null : (
        <ValueLine
          id={id}
          name={t('Pixels')}
          value={Math.round(margin / pixel)}
          unit="px"
          least={0}
          most={most}
          toSlider={(px) => (px / most) ** (1 / FINER)}
          fromSlider={(at) => Math.round(at ** FINER * most)}
          onChange={(px) => set(px * pixel)}
        />
      )}
    </div>
  );
}

/** Whether strokes are gathered until Done, once this window knows what the person chose. */
function useGathering(): boolean {
  const now = useGathers((s) => s.gathers);
  useEffect(() => {
    gathers();
  }, []);
  return now ?? false;
}

const useModelCard = (photoId: string) => ({
  photoId,
  things: ['erase'] as const,
  without: {
    name: msg('From around'),
    onPress: () => {
      setFillBy(photoId, 'texture');
      stopFinding();
      void eraseGathered(photoId);
    },
  },
});

/** The eraser's options. */
export function EraseOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const photo = usePhotoOf(photoId);
  const fill = useFillBy(photoId);
  const strokes = usePieces(photoId);
  const gathering = useGathering();
  const holes = useRetouch((s) => s.holes);
  const { without, ...card } = useModelCard(photoId);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={ERASE} />
      <div className="flex min-w-0 items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <RetouchAimLine photo={photo} />
        </div>
        <HelpTip label={t('How Erase works')}>
          <p className="m-0">
            {t('Paint over what should go. The gap fills in from around it.')}
          </p>
          <p className="m-0">
            {t(
              'Paint a wire from end to end: with its middle alone gone, it is drawn on.',
            )}
          </p>
          <p className="m-0">
            {t(
              'A layer over the fill keeps what is painted under it: move the fill below it in the list.',
            )}
          </p>
        </HelpTip>
      </div>
      <PaintOrBack tool={ERASE} paints={t('Erase')} />
      <BrushSizeLine frame={layerFrame(photo)} tool={ERASE} />
      <fieldset
        aria-label={t('Fill with')}
        className="m-0 flex min-w-0 gap-1 border-0 p-0"
      >
        {BY.map(({ fill: by, name }) => (
          <BarChip
            key={by}
            data-erase-by={by}
            pressed={fill === by}
            onClick={() => setFillBy(photoId, by)}
            className="min-w-0 flex-1"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <ThingCard
        photoId={card.photoId}
        things={card.things}
        without={{ ...without, name: t(without.name) }}
      />
      <MarginLines photo={photo} />
      <div className="flex flex-wrap gap-1">
        <BarChip
          data-show-holes
          pressed={holes}
          onClick={() => useRetouch.setState({ holes: !holes })}
        >
          <EraserIcon />
          {t('Show what is erased')}
        </BarChip>
      </div>
      <SpotsLines />
      <PenChips sizeOnly />
      <InsideSwitch photo={photo} />
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Gather, then erase')}
        </label>
        <Switch
          id={id}
          data-erase-gathers
          checked={gathering}
          onCheckedChange={setGathers}
        />
      </div>
      {gathering ? (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="pointer-coarse:h-11"
            disabled={!strokes.length}
            onClick={() => dropPieces(photoId)}
          >
            {t('Start over')}
          </Button>
          <Button
            size="sm"
            data-erase-gathered
            className="pointer-coarse:h-11"
            disabled={!strokes.length}
            onClick={() => void eraseGathered(photoId)}
          >
            {t('Erase')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The same in a phone's row. */
export function EraseRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const strokes = usePieces(photoId);
  const gathering = useGathering();
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={ERASE} />
      <BrushSizeRow frame={layerFrame(photo)} tool={ERASE} />
      {gathering ? (
        <BarTile
          label={t('Start over')}
          disabled={!strokes.length}
          onClick={() => dropPieces(photoId)}
          icon={<RotateCcwIcon className="size-4" />}
          className="shrink-0 pointer-coarse:size-11"
        />
      ) : null}
    </>
  );
}
