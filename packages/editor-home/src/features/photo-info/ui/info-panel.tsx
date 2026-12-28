'use client';

import {
  type InfoText,
  placeOf,
  sharedInfo,
  shownTaken,
  takenOf,
} from '@photo/doc';
import { msg, useLocale, useT, useWorksStore, type Work } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { type ReactNode, useMemo } from 'react';

import { exposureText, placeText, takenText } from '../lib/facts';
import { askInfo } from '../model/asks';
import { changedWords, say } from '../model/say';
import { Keywords } from './keywords';
import { PresetsMenu } from './presets-menu';
import { TextField } from './text-field';

const TEXTS: { field: InfoText; label: string; lines?: boolean }[] = [
  { field: 'title', label: msg('Title') },
  { field: 'caption', label: msg('Description'), lines: true },
  { field: 'creator', label: msg('Made by') },
  { field: 'copyright', label: msg('Copyright') },
];

const NONE: Work[] = [];

/** One thing known of a photo. */
function Fact({
  name,
  children,
  action,
}: {
  name: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
      <dt className="col-span-2 text-xs whitespace-nowrap text-muted-foreground">
        {name}
      </dt>
      <dd className="m-0 min-w-0 text-(length:--text-ui) [overflow-wrap:anywhere] tabular-nums">
        {children}
      </dd>
      {action}
    </div>
  );
}

const ACTION = 'text-muted-foreground pointer-coarse:h-11';

/** When they were taken: one time, or the first and the last; pressed, it can be put right. */
function Taken({ chosen }: { chosen: readonly Work[] }) {
  const t = useT();
  const locale = useLocale();
  const timed = chosen
    .filter(({ info, file }) => takenOf(info, file) !== null)
    .sort(
      (a, b) => (takenOf(a.info, a.file) ?? 0) - (takenOf(b.info, b.file) ?? 0),
    );
  const say = (work: Work | undefined) => {
    const taken = work && shownTaken(work.info, work.file);
    return taken ? takenText(taken, locale) : null;
  };
  const first = say(timed[0]);
  const last = say(timed.at(-1));
  // The first of them is the one a time is set for; those with none come after.
  const ids = [
    ...timed,
    ...chosen.filter(({ info, file }) => takenOf(info, file) === null),
  ].map(({ id }) => id);
  return (
    <Fact
      name={t('Taken')}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => askInfo({ taken: ids })}
          className={ACTION}
        >
          {t('Change…')}
        </Button>
      }
    >
      {first === null ? (
        <span className="text-faint">{t('Not known')}</span>
      ) : first === last ? (
        first
      ) : (
        <>
          {first} –<br />
          {last}
        </>
      )}
    </Fact>
  );
}

/** What the photo's own file says of it, and how large it is. */
function Facts({ work }: { work: Work }) {
  const t = useT();
  const { file, info } = work;
  const place = placeOf(info, file);
  const exposure = file && exposureText(file);
  return (
    <>
      {place ? (
        <Fact
          name={t('Place')}
          action={
            // Only what the person said comes off; the file's shows again.
            info.location ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() =>
                  void say([work.id], { location: null }, changedWords(1))
                }
                className={ACTION}
              >
                {t('Take off')}
              </Button>
            ) : null
          }
        >
          {placeText(place)}
        </Fact>
      ) : null}
      {file?.camera ? <Fact name={t('Camera')}>{file.camera}</Fact> : null}
      {file?.lens ? <Fact name={t('Lens')}>{file.lens}</Fact> : null}
      {exposure ? <Fact name={t('Exposure')}>{exposure}</Fact> : null}
      {file?.keywords?.length ? (
        <Fact name={t('Keywords in the file')}>{file.keywords.join(', ')}</Fact>
      ) : null}
      <Fact name={t('Size')}>
        {work.size.width} × {work.size.height} px
      </Fact>
    </>
  );
}

/**
 * What is said of the photos chosen, to read and to say: their texts, their
 * keywords, when they were taken, and for one what its file says. Several
 * show what they have alike, and what is said goes on all of them.
 */
export function InfoPanel({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const works = useWorksStore((s) => s.works) ?? NONE;
  const chosen = useMemo(() => {
    const of = new Set(ids);
    return works.filter(({ id }) => of.has(id));
  }, [works, ids]);
  const shared = useMemo(() => sharedInfo(chosen), [chosen]);
  const one = chosen.length === 1 ? chosen[0] : null;
  if (!chosen.length) {
    return (
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t('Select photos to see and write what they are.')}
      </p>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 className="m-0 min-w-0 text-(length:--text-ui) font-normal [overflow-wrap:anywhere]">
          {one ? one.name : t('{count} photos', { count: chosen.length })}
        </h3>
        <PresetsMenu ids={ids} shared={shared} />
      </div>
      {TEXTS.map(({ field, label, lines }) => (
        <TextField
          key={field}
          label={t(label)}
          text={shared.texts[field]}
          inFile={one?.file?.[field]}
          lines={lines}
          onSay={(value) =>
            void say(
              ids,
              { [field]: value },
              // One photo shows it there; of many, what they said is gone.
              one ? undefined : changedWords(ids.length),
            )
          }
        />
      ))}
      <Keywords chosen={chosen} all={works} shared={shared.keywords} />
      <dl className="m-0 grid grid-cols-1 gap-3">
        <Taken chosen={chosen} />
        {one ? <Facts work={one} /> : null}
      </dl>
    </div>
  );
}
