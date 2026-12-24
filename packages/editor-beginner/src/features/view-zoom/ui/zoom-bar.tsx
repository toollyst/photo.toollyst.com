'use client';

import {
  setHdrView,
  useHdrToggle,
  useKeyLabels,
  useStageView,
  useT,
  ZOOM_LEVELS,
  zoomStage,
} from '@photo/editor';
import { Kbd } from '@photo/ui/components/kbd';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { ZoomInIcon, ZoomOutIcon } from 'lucide-react';

import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
} from '../../../shared/ui/glass';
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

/**
 * An HDR photo on a screen that shows light brighter than white: that
 * light, or the picture every other screen shows (off). Nothing where it
 * would change nothing. On the bar's far side: the rest never moves.
 */
function HdrToggle({ photoId }: { photoId: string }) {
  const t = useT();
  const on = useHdrToggle(photoId);
  if (on === null) return null;
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <BarChip
              pressed={on}
              onClick={() => setHdrView(!on)}
              className="px-2"
            />
          }
        >
          HDR
        </TooltipTrigger>
        <TooltipContent>
          {on
            ? t('Show as on a screen without HDR')
            : t('Show light brighter than white')}
        </TooltipContent>
      </Tooltip>
      <BarSeparator />
    </>
  );
}

/**
 * The view, in a corner of the stage: zoom out, the level (a click fits the
 * photo again) and zoom in. The hand that moves the view is in the dock.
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
      <HdrToggle photoId={photoId} />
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
              className="px-1.5 tabular-nums"
            />
          }
        >
          {/* The widest level keeps the room; the level sits over it. */}
          <span className="grid justify-items-center">
            <span
              aria-hidden="true"
              className="invisible col-start-1 row-start-1"
            >
              {WIDEST}
            </span>
            <span className="col-start-1 row-start-1">{level}</span>
          </span>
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
