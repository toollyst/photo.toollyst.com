import { rich, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { Fragment } from 'react';

import { type CreditLine, creditsOf, LICENSES } from '../lib/credit';
import type { Sample } from '../model/types';

const LINK =
  'underline decoration-1 underline-offset-2 outline-none hover:text-pop-text focus-visible:ring-3 focus-visible:ring-pop-violet/50';

const link = (url: string, label: string, title?: string) => (
  <a key={url} href={url} rel="noreferrer" aria-label={title} className={LINK}>
    {label}
  </a>
);

/**
 * Who took a person's photos: their name the link to the photo's page, or
 * with several photos the name and a numbered link to each.
 */
const whoOf = (line: CreditLine, t: Translate) => {
  const by =
    line.urls.length === 1 ? (
      link(line.urls[0] as string, line.by)
    ) : (
      <>
        {line.by} (
        {line.urls.map((url, at) => (
          <Fragment key={url}>
            {at > 0 ? ', ' : null}
            {link(
              url,
              String(at + 1),
              t('Photo {n} by {by}', { n: at + 1, by: line.by }),
            )}
          </Fragment>
        ))}
        )
      </>
    );
  return rich(line.held ? t('{from}, {by}') : t('{by} on {from}'), {
    by,
    from: line.from,
  });
};

/**
 * Whose photos a sample works on, where from and under what license, in
 * one line on its page (what CC BY-SA asks for: the license, each work's
 * page, and what was changed); a blank canvas says it has none.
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
  const lines = creditsOf(sample);
  return (
    <p
      className={cn(
        'm-0 font-mono text-(length:--pop-type-2xs) tracking-wide text-pop-soft [overflow-wrap:anywhere]',
        className,
      )}
    >
      {lines.length === 0
        ? t('Drawn on a blank canvas, no photo')
        : rich(
            sample.credit.length > 1
              ? t('Photo credits: {who}')
              : t('Photo credit: {who}'),
            {
              who: lines.map((line, at) => {
                const license = LICENSES[line.license];
                return (
                  <Fragment key={line.urls[0]}>
                    {at > 0 ? ' · ' : null}
                    {whoOf(line, t)} (
                    {license.url ? (
                      <a href={license.url} rel="noreferrer" className={LINK}>
                        {t(license.name)}
                      </a>
                    ) : (
                      t(license.name)
                    )}
                    {line.changed ? `, ${t(line.changed)}` : null})
                  </Fragment>
                );
              }),
            },
          )}
    </p>
  );
}
