'use client';

import { PhoneSheet, useIsPhone, useT, type Work } from '@photo/editor';
import { type ReactNode, useMemo } from 'react';

import { showSide, useLibrary } from '../model/library';
import { LibrarySide } from './side';

/** The photos picked, else the one the keys are on. */
function useChosen(): readonly string[] {
  const picked = useLibrary((s) => s.picked);
  const at = useLibrary((s) => s.at);
  return useMemo(
    () => (picked.size ? [...picked] : at ? [at] : []),
    [picked, at],
  );
}

/** As high as the screen has under the bar, and there however far the photos scroll. */
const SIDE =
  'sticky top-12 h-[calc(100cqh-48px)] shrink-0 self-start border-border';

/** Its own ground, over what greets; as high as the screen under the bar, however few photos there are. */
const GROUND = 'min-h-[calc(100cqh-48px)] bg-deep';

/**
 * The photos with what is beside them: what they are in on the left, what
 * is said of the ones chosen on the right. On a phone each is a sheet over
 * them.
 */
export function LibrarySides({
  works,
  info,
  children,
}: {
  works: readonly Work[];
  info: (ids: readonly string[]) => ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const isPhone = useIsPhone();
  const sides = useLibrary((s) => s.sides);
  // Faces are named, not told of.
  const hasInfo = useLibrary((s) => s.sides.info && s.place.kind !== 'faces');
  const chosen = useChosen();
  const names = {
    list: t('Collections and keywords'),
    info: t('Information'),
  };
  if (isPhone) {
    return (
      <>
        <div className={`${GROUND} -mx-4 px-4 pt-2`}>{children}</div>
        <PhoneSheet
          title={names.list}
          open={sides.list}
          onOpenChange={(open) => showSide('list', open)}
        >
          <div className="h-[60svh]">
            <LibrarySide works={works} onGo={() => showSide('list', false)} />
          </div>
        </PhoneSheet>
        <PhoneSheet
          title={names.info}
          open={hasInfo}
          onOpenChange={(open) => showSide('info', open)}
        >
          {hasInfo ? info(chosen) : null}
        </PhoneSheet>
      </>
    );
  }
  return (
    <div className={`${GROUND} -mx-8 flex min-w-0 gap-4 px-8`}>
      {sides.list ? (
        <aside aria-label={names.list} className={`${SIDE} -ml-3 w-56 pb-2`}>
          <LibrarySide works={works} />
        </aside>
      ) : null}
      <div className="mt-2 min-w-0 flex-1">{children}</div>
      {hasInfo ? (
        <aside
          aria-label={names.info}
          className={`${SIDE} -mr-4 w-72 scrollbar-thin overflow-y-auto border-l py-2 pr-4 pl-4 scrollbar-thumb-border scrollbar-track-transparent`}
        >
          {info(chosen)}
        </aside>
      ) : null}
    </div>
  );
}
