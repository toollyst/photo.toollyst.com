'use client';

import {
  ModelsCard,
  msg,
  useModelsNeed,
  useT,
  useWorksStore,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { useEffect } from 'react';

import { useLibrary } from '../model/library';
import {
  findShowing,
  LOOKS,
  letBe,
  loadLetBe,
  lookOn,
  stopLooking,
  useVisualSearch,
} from '../model/visual-search';

/** How long the photos rest before new ones are looked at, ms. */
const REST_MS = 3000;

/** Looks at Home's photos in the background, while the device has the model. */
function useLookingOn(isHere: boolean) {
  const works = useWorksStore((s) => s.works);
  useEffect(() => {
    if (!isHere || !works?.length) return;
    const timer = setTimeout(() => void lookOn(), REST_MS);
    return () => clearTimeout(timer);
  }, [isHere, works]);
}

/**
 * Under the bar while words are looked for: that photos can be found by
 * what they show too, and what that takes; then how far looking at them is.
 */
export function VisualSearch() {
  const t = useT();
  const need = useModelsNeed(LOOKS);
  const isHere = need.state === 'here';
  useLookingOn(isHere);
  const text = useLibrary((s) => s.filter.text?.trim());
  const isFinding = !!text;
  const isLetBe = useVisualSearch((s) => s.isLetBe);
  useEffect(loadLetBe, []);
  // It came while words wait for it.
  useEffect(() => {
    if (isHere && text) findShowing(text);
  }, [isHere, text]);
  const { going, stopped, left, broke } = useVisualSearch();
  if (!isFinding || need.state === 'asking') return null;
  if (!isHere) {
    return isLetBe && need.state === 'missing' ? null : (
      <ModelsCard
        items={LOOKS}
        words={msg(
          'Find photos by what they show too: “a dog on a beach”. It needs a model on this device: {size}. Your photos stay here.',
        )}
        onClose={letBe}
        className="my-2 max-w-xl"
      />
    );
  }
  if (!going && !broke && !(stopped && left)) return null;
  return (
    <div
      data-visual-search
      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
    >
      <p
        role="status"
        className="m-0 min-w-0 tabular-nums [overflow-wrap:anywhere]"
      >
        {going
          ? t('Looking at what photos show: {done} of {total}', going)
          : broke
            ? t('What photos show couldn’t be looked at.')
            : t('{count} photos aren’t looked at yet.', { count: left })}
      </p>
      {going ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={stopLooking}
          className="pointer-coarse:h-11"
        >
          {t('Stop')}
        </Button>
      ) : (
        <Button
          size="sm"
          onClick={() => void lookOn(true)}
          className="pointer-coarse:h-11"
        >
          {broke ? t('Try again') : t('Go on')}
        </Button>
      )}
    </div>
  );
}
