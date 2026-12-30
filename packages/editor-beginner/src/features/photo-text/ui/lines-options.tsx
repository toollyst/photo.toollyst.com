'use client';

import { cn, useDelayed, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip, IconButton } from '@photo/ui-fields';
import {
  CopyIcon,
  LoaderCircleIcon,
  ScanTextIcon,
  SlidersHorizontalIcon,
  TypeIcon,
} from 'lucide-react';

import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import { copyLines } from '../model/copy';
import { makeTexts, readLines, stopMaking, useLines } from '../model/lines';
import { useLinesLeft, useMaking } from '../model/use-lines';

/** How far making them is, once it takes a while, and a way out. */
function Making({ photoId }: { photoId: string }) {
  const t = useT();
  const making = useLines((s) => s.making);
  const slow = useDelayed(making?.photoId === photoId);
  if (!slow || !making) return null;
  const { lines, done } = making;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <LoaderCircleIcon className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      <p
        role="status"
        className="m-0 min-w-0 flex-1 text-(length:--text-ui) tabular-nums"
      >
        {lines.length > 1
          ? t('Finding the fonts: {done} of {all}', {
              done,
              all: lines.length,
            })
          : t('Finding the font…')}
      </p>
      <BarChip onClick={stopMaking}>{t('Cancel')}</BarChip>
    </div>
  );
}

/** What the text in the photo says, a line each, and what is done with it. */
export function LinesOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const lines = useLinesLeft(photoId);
  const busy = useMaking(photoId).length > 0;
  const over = useLines((s) => s.over);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex min-w-0 items-start gap-1.5">
        <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Press a line on the photo and type.')}
        </p>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'The letters are taken off the photo and set again as text, in the font most like them. More fonts like them are with the text.',
            )}
          </p>
        </HelpTip>
      </div>
      <ThingCard photoId={photoId} things={['words']} />
      {lines?.length ? (
        <>
          <div className="flex min-w-0 flex-wrap gap-1.5">
            <Button
              variant="outline"
              size="sm"
              data-lines-all
              disabled={busy}
              onClick={() => void makeTexts(photoId, lines)}
              className="gap-1.5 pointer-coarse:h-11"
            >
              <TypeIcon />
              {t('Make all of them text')}
            </Button>
            <BarChip data-lines-copy onClick={() => void copyLines(lines)}>
              <CopyIcon />
              {t('Copy all')}
            </BarChip>
          </div>
          <Making photoId={photoId} />
          <ul
            aria-label={t('Text in the photo')}
            className="m-0 grid list-none grid-cols-1 gap-0.5 p-0"
          >
            {lines.map((line) => (
              <li
                key={`${line.x} ${line.y} ${line.text}`}
                onPointerEnter={() => useLines.setState({ over: line })}
                onPointerLeave={() => useLines.setState({ over: null })}
                className={cn(
                  'flex min-w-0 items-center gap-1 rounded-lg hover:bg-accent',
                  over === line && 'bg-accent',
                )}
              >
                <button
                  type="button"
                  data-line-row
                  disabled={busy}
                  onClick={() => void makeTexts(photoId, [line])}
                  className="min-h-8 min-w-0 flex-1 rounded-lg px-2 py-1 text-left text-(length:--text-ui) outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                >
                  {line.text}
                </button>
                <IconButton
                  label={t('Copy “{text}”', { text: line.text })}
                  icon={<CopyIcon />}
                  onClick={() => void copyLines([line])}
                  className="shrink-0 text-muted-foreground pointer-coarse:size-11"
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div>
        <BarChip data-lines-again onClick={() => void readLines(photoId)}>
          <ScanTextIcon />
          {t('Read again')}
        </BarChip>
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function LinesRow({ photoId }: { photoId: string }) {
  const t = useT();
  const lines = useLinesLeft(photoId);
  const busy = useMaking(photoId).length > 0;
  const some = !!lines?.length;
  return (
    <>
      <BarChip
        data-lines-all
        disabled={!some || busy}
        onClick={() => lines && void makeTexts(photoId, lines)}
        className="h-11 shrink-0 px-2"
      >
        <TypeIcon />
        {t('Make all of them text')}
      </BarChip>
      <BarChip
        data-lines-copy
        disabled={!some}
        onClick={() => lines && void copyLines(lines)}
        className="h-11 shrink-0 px-2"
      >
        <CopyIcon />
        {t('Copy all')}
      </BarChip>
    </>
  );
}

export function LinesMore({ photoId }: { photoId: string }) {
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
