'use client';

import { useT } from '@photo/editor';
import { MAX_WIDTH_SHARE, withWidthAt } from '@photo/engine';
import { MinusIcon, Trash2Icon } from 'lucide-react';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import {
  changeWidths,
  letWidthGo,
  putWidths,
  usePickedOn,
  useWideLine,
  useWidthReach,
} from '../model/widths';
import { takeWidthAway } from './width-stage';

/** The place picked: where along the line, and how wide the line is there. */
export function WidthOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const line = useWideLine(photoId);
  const picked = usePickedOn(line);
  const reach = useWidthReach((s) => s.reach);
  if (!line) {
    return <Says>{t('Select a shape or a path first.')}</Says>;
  }
  const point = line.points[picked];
  const whole = line.width;
  const most = Math.max(1, Math.round((whole * MAX_WIDTH_SHARE) / 100));
  return (
    <div className="grid grid-cols-1 gap-3">
      <Says>
        {t(
          'Pull away from the line to make it wider there, push to it to make it thinner. It fades out as far off as it reaches. A press on the line puts a place there.',
        )}
      </Says>
      <ValueLine
        id={`${id}-reach`}
        name={t('Reaches')}
        unit="%"
        value={reach}
        least={1}
        most={100}
        toSlider={(at) => at / 100}
        fromSlider={(at) => Math.max(1, Math.round(at * 100))}
        onChange={(next) => useWidthReach.setState({ reach: next })}
      />
      {point ? (
        <>
          <ValueLine
            id={`${id}-width`}
            name={t('Width here')}
            unit="px"
            value={Math.round((whole * point.width) / 100)}
            least={0}
            most={most}
            toSlider={(px) => px / most}
            fromSlider={(at) => Math.round(at * most)}
            onChange={(px) =>
              changeWidths(
                photoId,
                ({ points }) => ({
                  points: withWidthAt(points, picked, {
                    width: (100 * px) / (whole || 1),
                  }),
                  index: picked,
                }),
                'wide',
              )
            }
          />
          <ValueLine
            id={`${id}-place`}
            name={t('Along the line')}
            unit="%"
            value={Math.round(point.at)}
            least={0}
            most={100}
            toSlider={(at) => at / 100}
            fromSlider={(at) => Math.round(at * 100)}
            onChange={(at) =>
              changeWidths(
                photoId,
                ({ points }) => ({
                  points: withWidthAt(points, picked, { at }),
                  index: picked,
                }),
                'along',
              )
            }
          />
        </>
      ) : null}
      <WidthButtons photoId={photoId} />
    </div>
  );
}

/** What is done with the places: also a phone's row. */
export function WidthButtons({ photoId }: { photoId: string }) {
  const t = useT();
  const line = useWideLine(photoId);
  const picked = usePickedOn(line);
  return (
    <div className="flex gap-1">
      <BarChip
        disabled={picked < 0}
        onClick={() => takeWidthAway(photoId, picked)}
        className="shrink-0"
      >
        <Trash2Icon className="size-4" />
        {t('Remove place')}
      </BarChip>
      <BarChip
        disabled={!line?.points.length}
        onClick={() => {
          if (!line) return;
          letWidthGo();
          putWidths(photoId, line.stepId, []);
        }}
        className="shrink-0"
      >
        <MinusIcon className="size-4" />
        {t('Make even')}
      </BarChip>
    </div>
  );
}
