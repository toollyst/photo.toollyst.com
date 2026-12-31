'use client';

import {
  type GeoPoint,
  type InfoText,
  placeOf,
  sharedInfo,
  shownTaken,
  takenOf,
} from '@photo/doc';
import { msg, useLocale, useT, useWorksStore, type Work } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { type ReactNode, useMemo } from 'react';
import { changedWords, say } from '../../../shared/model/say';
import { exposureText, placeText, takenText } from '../lib/facts';
import { askInfo } from '../model/asks';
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

/** Where they were taken: one place, or how many have one; pressed, it can be said or shown on the map. */
function Where({
  chosen,
  onMap,
}: {
  chosen: readonly Work[];
  /** Shows them on the map. */
  onMap?: (places: GeoPoint[]) => void;
}) {
  const t = useT();
  const places = chosen.flatMap(({ info, file }) => placeOf(info, file) ?? []);
  const words = new Set(places.map(placeText));
  return (
    <Fact
      name={t('Place')}
      action={
        <Button
          variant="ghost"
          size="xs"
          aria-label={t('Change the place')}
          onClick={() => askInfo({ place: chosen.map(({ id }) => id) })}
          className={ACTION}
        >
          {t('Change…')}
        </Button>
      }
    >
      {!places.length ? (
        <span className="text-faint">{t('Not known')}</span>
      ) : (
        <button
          type="button"
          title={t('Show on the map')}
          disabled={!onMap}
          onClick={() => onMap?.(places)}
          className="rounded-sm text-left underline-offset-2 outline-none enabled:hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {words.size === 1 && places.length === chosen.length
            ? [...words][0]
            : t('{count} of {total} have one', {
                count: places.length,
                total: chosen.length,
              })}
        </button>
      )}
    </Fact>
  );
}

/** What the photo's own file says of it, and how large it is. */
function Facts({ work }: { work: Work }) {
  const t = useT();
  const { file } = work;
  const exposure = file && exposureText(file);
  return (
    <>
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
export function InfoPanel({
  ids,
  onMap,
}: {
  ids: readonly string[];
  onMap?: (places: GeoPoint[]) => void;
}) {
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
        <Where chosen={chosen} onMap={onMap} />
        {one ? <Facts work={one} /> : null}
      </dl>
    </div>
  );
}
