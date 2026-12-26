'use client';

import { type Photo, usePhotoStore, useT } from '@photo/editor';
import type { QuadShape } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { SlidersHorizontalIcon } from 'lucide-react';

import type { Ratio } from '../../../shared/lib/ratios';
import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import {
  letGoOf,
  PaperChips,
  RatioFields,
} from '../../../shared/ui/ratio-fields';
import { done, putRatio, startOver, useInHand } from '../model/in-hand';

/** A ratio in two numbers, the smaller 1: `1.41 : 1`. */
export function sayRatio(ratio: number): string {
  return ratio >= 1 ? `${two(ratio)} : 1` : `1 : ${two(1 / ratio)}`;
}

/** What told the shape, in words. */
function useSaid(shape: QuadShape | null): string {
  const t = useT();
  if (!shape) return '';
  const ratio = sayRatio(shape.ratio);
  if (shape.by === 'lens') {
    return t('{ratio}, worked out from the lens it was taken with.', { ratio });
  }
  if (shape.by === 'corners') {
    return t('{ratio}, worked out from the corners.', { ratio });
  }
  return t(
    'About {ratio}. This is a guess: the photo doesn’t say its lens. Pick the paper if you know it.',
    { ratio },
  );
}

const two = (n: number) => Math.round(n * 100) / 100;

/** A shape found, in two numbers to type over: the smaller is 1. */
const ofShape = (shape: QuadShape | null): Ratio | null =>
  shape &&
  (shape.ratio >= 1
    ? { width: two(shape.ratio), height: 1 }
    : { width: 1, height: two(1 / shape.ratio) });

/** The perspective crop's options: what shape comes out, starting over, and Done. */
export function CornerOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Options photo={photo} /> : null;
}

function Options({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const { ratio, shape, on, changed } = useInHand(photo);
  const set = ratio === 'auto' ? null : ratio;
  const said = useSaid(shape);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('Shape')}
        className="flex flex-wrap items-center gap-1"
      >
        <BarChip
          pressed={!set}
          onClick={(event) => {
            letGoOf(event);
            if (set) putRatio(photoId, 'auto');
          }}
          className="px-2 pointer-coarse:min-w-11"
        >
          {t('Auto', undefined, 'shape')}
        </BarChip>
        <PaperChips
          ratio={set}
          like={set ?? ofShape(shape)}
          onPick={(to) => putRatio(photoId, to)}
        />
        <HelpTip label={t('How the perspective crop works')}>
          <p className="m-0">
            {t(
              'Put the corners on a page, a sign or a painting seen from the side. It comes out as seen face on.',
            )}
          </p>
        </HelpTip>
      </div>
      <RatioFields
        ratio={set ?? ofShape(shape)}
        onChange={(to) => putRatio(photoId, to)}
      />
      {/* As tall as the longest of them, so nothing under it moves. */}
      <p
        role="status"
        data-shape-by={set ? 'set' : shape?.by}
        className="m-0 min-h-[3lh] text-xs text-muted-foreground [overflow-wrap:anywhere]"
      >
        {set ? null : said}
      </p>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-11"
          disabled={!on && !changed}
          onClick={() => startOver(photoId)}
        >
          {t('Start over', undefined, 'crop')}
        </Button>
        <Button
          size="sm"
          className="pointer-coarse:h-11"
          onClick={() => done(photoId)}
        >
          {t('Done')}
        </Button>
      </div>
    </div>
  );
}

/** The same in a phone's row, which has its own Done: the shape; the rest is in the sheet. */
export function CornerRow({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Row photo={photo} /> : null;
}

function Row({ photo }: { photo: Photo }) {
  const t = useT();
  const { ratio, shape } = useInHand(photo);
  const shown = ratio === 'auto' ? shape?.ratio : ratio.width / ratio.height;
  return (
    <>
      <span className="min-w-0 flex-1 text-center font-mono text-xs whitespace-nowrap tabular-nums">
        {shown ? sayRatio(shown) : ''}
      </span>
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photo.id)}
        icon={<SlidersHorizontalIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
