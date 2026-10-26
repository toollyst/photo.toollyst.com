import { rich, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { Fragment } from 'react';

import { creditsOf, LICENSES } from '../lib/credit';
import type { Sample } from '../model/types';

const LINK =
  'underline decoration-1 underline-offset-2 outline-none hover:text-pop-text focus-visible:ring-3 focus-visible:ring-pop-violet/50';

/**
 * Whose photos a sample works on, where from and under what license, in
 * one line on its page (what CC BY-SA asks for: the license, and what was
 * changed); a blank canvas says it has none.
 */
export function SampleCredit({
  sample,
  t,
  className,
}: {
  sample: Sample;
  t: Translate;
  className?: string;
}) {
  const photos = creditsOf(sample);
  return (
    <p
      className={cn(
        'm-0 font-mono text-(length:--pop-type-2xs) tracking-wide text-pop-soft [overflow-wrap:anywhere]',
        className,
      )}
    >
      {photos.length === 0
        ? t('Drawn on a blank canvas, no photo')
        : rich(
            sample.credit.length > 1
              ? t('Photo credits: {who}')
              : t('Photo credit: {who}'),
            {
              who: photos.map((photo, at) => {
                const license = LICENSES[photo.license];
                return (
                  <Fragment key={photo.url}>
                    {at > 0 ? ' · ' : null}
                    {rich(t('{by} on {from}'), {
                      by: (
                        <a href={photo.url} rel="noreferrer" className={LINK}>
                          {photo.by}
                        </a>
                      ),
                      from: photo.from,
                    })}{' '}
                    (
                    {license.url ? (
                      <a href={license.url} rel="noreferrer" className={LINK}>
                        {t(license.name)}
                      </a>
                    ) : (
                      t(license.name)
                    )}
                    {photo.changed ? `, ${t(photo.changed)}` : null})
                  </Fragment>
                );
              }),
            },
          )}
    </p>
  );
}
