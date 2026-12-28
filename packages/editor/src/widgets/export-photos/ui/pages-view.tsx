'use client';

import type { PrintPhoto } from '@photo/doc';
import { sameData } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { Page } from '../../../features/print-photos';

import { useT } from '../../../shared/i18n';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import type { PageView, Share } from '../model/page-kinds';
import { PageCanvas } from './page-canvas';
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

/** Where the left of the dialog shows what will be, as large as there is room. */
export function Stage({
  width,
  height,
  isBusy,
  failed,
  children,
}: {
  width: number;
  height: number;
  isBusy: boolean;
  failed: string | null;
  children: ReactNode;
}) {
  const t = useT();
  const isSlow = useDelayed(isBusy);
  return (
    <div
      data-pages-stage
      aria-busy={isBusy}
      className="[container-type:size] relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted p-4 max-sm:p-2"
    >
      <div className="[container-type:size] grid size-full place-items-center">
        <div
          className="relative shadow-md"
          style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(100cqw, 100cqh * ${width / height})`,
          }}
        >
          {children}
        </div>
      </div>
      {failed ? (
        <p
          role="alert"
          className="absolute inset-0 m-0 grid place-items-center bg-muted p-6 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t(failed)}
        </p>
      ) : null}
      {isSlow ? (
        <Spinner className="absolute top-2 right-2 size-4 rounded-full bg-black/50 p-0.5 text-white" />
      ) : null}
    </div>
  );
}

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
