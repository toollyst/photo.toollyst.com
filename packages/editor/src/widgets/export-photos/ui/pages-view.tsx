'use client';

import type { PrintPhoto } from '@photo/doc';
import { sameData } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { Page } from '../../../features/print-photos';

import { useT } from '../../../shared/i18n';
import { PageCanvas } from '../../../shared/ui/page-canvas';
import { Stage } from '../../../shared/ui/split-stage';
import type { PageView, Share } from '../model/page-kinds';
import { PageSketch } from './page-sketch';
import { PageSlots } from './page-slots';
import { PageStrip } from './page-strip';
import { type Makers, useDrawnPage } from './use-pages';

const inside = ({ x, y, width, height }: Share) => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${width * 100}%`,
  height: `${height * 100}%`,
});

/** Which of them it is, and the ones beside it a press away. */
export function Pager({
  at,
  count,
  onAt,
  before,
  after,
}: {
  at: number;
  count: number;
  onAt: (index: number) => void;
  before: string;
  after: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={before}
        disabled={!at}
        onClick={() => onAt(at - 1)}
        className="pointer-coarse:size-11"
      >
        <ChevronLeftIcon />
      </Button>
      <span className="text-xs whitespace-nowrap tabular-nums">
        {t('{done} of {total}', { done: at + 1, total: count })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={after}
        disabled={at >= count - 1}
        onClick={() => onAt(at + 1)}
        className="pointer-coarse:size-11"
      >
        <ChevronRightIcon />
      </Button>
    </div>
  );
}

/** Whether a page is laid out as another: its picture stands for it till its own is drawn. */
const isLaid = (drawn: Page | undefined, page: PageView) =>
  !!drawn &&
  drawn.width === page.width &&
  drawn.height === page.height &&
  sameData((drawn as PageView).slots, page.slots);

/** Pages as they will be, one of them large and the rest in a row; its photos change places by hand. */
export function PagesView({
  pages,
  small,
  photos,
  makers,
  at,
  onAt,
  onSwap,
  nameOf,
  note,
}: {
  pages: readonly PageView[];
  /** The same pages, small. */
  small: readonly PageView[];
  photos: readonly PrintPhoto[];
  makers: Makers | null;
  at: number;
  onAt: (index: number) => void;
  onSwap: (from: number, to: number) => void;
  nameOf: (index: number) => string;
  /** Said under it: what is wrong with a page, or how large it is. */
  note: ReactNode;
}) {
  const t = useT();
  const page = pages[at] ?? null;
  const { drawn, failed, isDrawing } = useDrawnPage(page, makers);
  if (!page) {
    return (
      <Stage width={3} height={2} isBusy={false} failed={null}>
        <p
          role="alert"
          className="absolute inset-0 m-0 grid place-items-center p-6 text-center text-xs text-muted-foreground"
        >
          {t('No photo fits the page as set: make the margins smaller.')}
        </p>
      </Stage>
    );
  }
  return (
    <>
      <Stage
        width={page.width}
        height={page.height}
        isBusy={isDrawing}
        failed={failed}
      >
        {isLaid(drawn?.page, page) ? (
          <PageCanvas
            picture={drawn?.picture ?? null}
            className="absolute inset-0 size-full bg-white"
          />
        ) : (
          <PageSketch page={page} photos={photos} />
        )}
        {page.cut ? (
          <>
            <span
              aria-hidden
              className="pointer-events-none absolute border border-destructive/70"
              style={inside(page.cut.trim)}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute border border-dashed border-primary/60"
              style={inside(page.cut.safe)}
            />
          </>
        ) : null}
        <PageSlots
          page={page}
          photos={photos}
          onSwap={onSwap}
          firstOn={(index) => pages[index]?.slots[0]?.photo ?? null}
        />
      </Stage>
      <div className="flex min-h-9 items-center gap-2">
        <div className="min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {note}
        </div>
        {pages.length > 1 ? (
          <Pager
            at={at}
            count={pages.length}
            onAt={onAt}
            before={t('Page before')}
            after={t('Page after')}
          />
        ) : null}
      </div>
      {pages.length > 1 ? (
        <PageStrip
          pages={small}
          maker={makers?.rough ?? null}
          at={at}
          onAt={onAt}
          nameOf={nameOf}
        />
      ) : null}
    </>
  );
}
