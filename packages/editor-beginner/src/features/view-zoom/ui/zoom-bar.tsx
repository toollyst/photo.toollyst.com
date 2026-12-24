'use client';

import {
  cn,
  useKeyLabels,
  useStageView,
  useT,
  ZOOM_LEVELS,
  zoomStage,
} from '@photo/editor';
import { Kbd } from '@photo/ui/components/kbd';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { ZoomInIcon, ZoomOutIcon } from 'lucide-react';

import { BarChip, BarTile, GlassBar } from '../../../shared/ui/glass';
import { VIEW_KEYS } from '../model/keys';

/** A scale as a zoom level: 100%, 6.3%, 3200%. */
const zoomPercent = (scale: number) => {
  const percent = scale * 100;
  return `${percent < 10 ? Math.round(percent * 10) / 10 : Math.round(percent)}%`;
};

const MIN = ZOOM_LEVELS[0] ?? 0;
const MAX = ZOOM_LEVELS[ZOOM_LEVELS.length - 1] ?? Number.POSITIVE_INFINITY;
/** The widest level, whose room the level always keeps, so nothing moves. */
const WIDEST = zoomPercent(MAX);

/** The level, in the room of the widest there is. */
const Level = ({ level }: { level: string }) => (
  <span className="grid justify-items-center tabular-nums">
    <span aria-hidden="true" className="invisible col-start-1 row-start-1">
      {WIDEST}
    </span>
    <span className="col-start-1 row-start-1">{level}</span>
  </span>
);

/** The view on a phone's bar: the level alone, the rest behind it. */
export function ZoomButton({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const level = zoomPercent(useStageView((s) => s.scales[photoId] ?? 1));
  return (
    <Popover>
      <PopoverTrigger
        render={
          <BarChip
            aria-label={t('Zoom, {level}', { level })}
            className={cn('px-1.5', className)}
          />
        }
      >
        <Level level={level} />
      </PopoverTrigger>
      <PopoverContent className="w-auto rounded-xl p-0">
        <ZoomBar photoId={photoId} className={BARE} />
      </PopoverContent>
    </Popover>
  );
}

/** On a bar of another's, not on glass of its own. */
export const BARE = 'bg-transparent shadow-none ring-0 backdrop-blur-none';

/**
 * The view, on the top bar: zoom out, the level (a click fits the photo
 * again) and zoom in. The hand that moves the view is in the dock.
 */
export function ZoomBar({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const fitKey = keyOf(VIEW_KEYS.fit.id);
  const scale = useStageView((s) => s.scales[photoId] ?? 1);
  const level = zoomPercent(scale);
  return (
    <GlassBar label={t('Zoom')} className={className}>
      <BarTile
        label={t('Zoom out')}
        shortcut={keyOf(VIEW_KEYS.zoomOut.id)}
        disabled={scale <= MIN * 1.001}
        onClick={() => zoomStage(photoId, 'out')}
        icon={<ZoomOutIcon className="size-[18px]" />}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <BarChip
              aria-label={t('{level}, fit on screen', { level })}
              data-testid="zoom-level"
              onClick={() => zoomStage(photoId, 'fit')}
              className="px-1.5"
            />
          }
        >
          <Level level={level} />
        </TooltipTrigger>
        <TooltipContent>
          {t('Fit on screen')}
          {fitKey ? <Kbd>{fitKey}</Kbd> : null}
        </TooltipContent>
      </Tooltip>
      <BarTile
        label={t('Zoom in')}
        shortcut={keyOf(VIEW_KEYS.zoomIn.id)}
        disabled={scale >= MAX / 1.001}
        onClick={() => zoomStage(photoId, 'in')}
        icon={<ZoomInIcon className="size-[18px]" />}
      />
    </GlassBar>
  );
}
