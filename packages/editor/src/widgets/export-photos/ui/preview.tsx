'use client';

import type { Anchor, ExportSettings } from '@photo/doc';
import { ANCHOR_OPTIONS } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { type MouseEvent, useLayoutEffect, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { formatBytes } from '../../../shared/lib/format';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import { cn } from '../../../shared/lib/utils';
import { useMade } from './use-made';

function Picture({
  picture,
  onPlace,
}: {
  picture: ImageBitmap;
  /** A press on a ninth of it; none where there is nothing to place. */
  onPlace?: (anchor: Anchor) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  const place = (event: MouseEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // The picture stands whole in its place, bands beside it.
    const scale = Math.min(
      box.width / picture.width,
      box.height / picture.height,
    );
    const at = (point: number, size: number, length: number) => {
      const inside = (point - size / 2) / (length * scale) + 0.5;
      return Math.max(0, Math.min(2, Math.floor(inside * 3)));
    };
    const column = at(event.clientX - box.left, box.width, picture.width);
    const row = at(event.clientY - box.top, box.height, picture.height);
    onPlace?.(ANCHOR_OPTIONS[row * 3 + column].value as Anchor);
  };
  return (
    // The nine places have their own buttons too, for keys.
    <canvas
      ref={ref}
      data-export-picture
      onClick={onPlace && place}
      className={cn(
        'absolute inset-0 size-full object-contain',
        onPlace && 'cursor-pointer',
      )}
    />
  );
}

/** The file a photo will be, and which of them it is; the others are a press away. */
export function Preview({
  ids,
  settings,
  onChange,
}: {
  ids: readonly string[];
  settings: ExportSettings;
  onChange: (change: Partial<ExportSettings>) => void;
}) {
  const t = useT();
  const [at, setAt] = useState(0);
  const index = Math.min(at, ids.length - 1);
  const { made, failed, isMaking } = useMade(
    ids[index],
    settings,
    index,
    ids.length > 1,
  );
  const isSlow = useDelayed(isMaking);
  const { watermark } = settings;
  return (
    <div
      data-export-preview
      aria-busy={isMaking}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 px-5 pb-5 max-sm:h-[38dvh] max-sm:flex-none max-sm:pb-3"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted">
        {made?.picture ? (
          <Picture
            picture={made.picture}
            onPlace={
              watermark
                ? (anchor) => onChange({ watermark: { ...watermark, anchor } })
                : undefined
            }
          />
        ) : null}
        {failed ? (
          <p
            role="alert"
            className="absolute inset-0 m-0 grid place-items-center p-6 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]"
          >
            {t(failed)}
          </p>
        ) : null}
        {isSlow ? (
          <Spinner className="absolute top-2 right-2 size-4 rounded-full bg-black/50 p-0.5 text-white" />
        ) : null}
      </div>
      <div className="flex min-h-9 items-center gap-2">
        <div className="min-w-0 flex-1 text-xs">
          <p data-export-name className="m-0 [overflow-wrap:anywhere]">
            {made?.name ?? ' '}
          </p>
          <p className="m-0 text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
            {made
              ? [
                  `${made.width} × ${made.height}`,
                  formatBytes(made.bytes),
                  made.count > 1
                    ? t('the first of {count} files', { count: made.count })
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : ' '}
          </p>
        </div>
        {ids.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('Photo before')}
              disabled={!index}
              onClick={() => setAt(index - 1)}
              className="pointer-coarse:size-11"
            >
              <ChevronLeftIcon />
            </Button>
            <span className="text-xs whitespace-nowrap tabular-nums">
              {t('{done} of {total}', { done: index + 1, total: ids.length })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('Photo after')}
              disabled={index === ids.length - 1}
              onClick={() => setAt(index + 1)}
              className="pointer-coarse:size-11"
            >
              <ChevronRightIcon />
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
