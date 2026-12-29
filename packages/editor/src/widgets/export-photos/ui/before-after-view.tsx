'use client';

import type { BeforeAfterSettings } from '@photo/doc';
import { useEffect, useMemo, useState } from 'react';

import {
  type BeforeAfter,
  openBeforeAfter,
} from '../../../features/print-photos';
import { useT } from '../../../shared/i18n';
import { PageCanvas } from '../../../shared/ui/page-canvas';
import { Stage } from '../../../shared/ui/split-stage';
import { targetOf } from '../model/targets';
import { Pager } from './pages-view';
import { useDrawnPage } from './use-pages';

/** As large as it is drawn on the screen. */
const SHOWN = 1400;
/** A photo's shape till it is read. */
const ANY = { width: 3, height: 2 };

/** One of the photos before and after, as its picture will be. */
export function BeforeAfterView({
  ids,
  settings,
}: {
  ids: readonly string[];
  settings: BeforeAfterSettings;
}) {
  const t = useT();
  const [at, setAt] = useState(0);
  const index = Math.min(at, ids.length - 1);
  const id = ids[index];
  const [opened, setOpened] = useState<{ id: string; two: BeforeAfter } | null>(
    null,
  );
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(
    null,
  );
  useEffect(() => {
    let isAsked = true;
    let two: BeforeAfter | null = null;
    openBeforeAfter(id, targetOf, true).then(
      (made) => {
        if (!isAsked) return made.close();
        two = made;
        setOpened({ id, two: made });
      },
      (error) =>
        isAsked &&
        setFailed({
          id,
          why: error instanceof Error ? error.message : String(error),
        }),
    );
    return () => {
      isAsked = false;
      two?.close();
    };
  }, [id]);
  const two = opened?.id === id ? opened.two : null;
  const page = useMemo(
    () => two?.pageOf(settings, SHOWN) ?? null,
    [two, settings],
  );
  const makers = useMemo(
    () => (two ? { rough: two.maker, sharp: two.maker } : null),
    [two],
  );
  const whole = two?.pageOf(settings, Number.POSITIVE_INFINITY);
  const { drawn, failed: undrawn, isDrawing } = useDrawnPage(page, makers);
  const why = failed?.id === id ? failed.why : undrawn;
  return (
    <>
      <Stage
        {...(page ?? ANY)}
        isBusy={!why && (isDrawing || !two)}
        failed={why}
      >
        <PageCanvas
          picture={two ? (drawn?.picture ?? null) : null}
          className="absolute inset-0 size-full"
        />
      </Stage>
      <div className="flex min-h-9 items-center gap-2">
        <div className="min-w-0 flex-1 text-xs">
          <p className="m-0 [overflow-wrap:anywhere]">{two?.name ?? ' '}</p>
          <p className="m-0 text-muted-foreground tabular-nums">
            {whole ? `${whole.width} × ${whole.height}` : ' '}
          </p>
        </div>
        {ids.length > 1 ? (
          <Pager
            at={index}
            count={ids.length}
            onAt={setAt}
            before={t('Photo before')}
            after={t('Photo after')}
          />
        ) : null}
      </div>
    </>
  );
}
