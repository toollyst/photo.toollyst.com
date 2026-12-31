'use client';

import {
  cn,
  type EyesFound,
  msg,
  openBeside,
  type Photo,
  pickPhotoFiles,
  useT,
} from '@photo/editor';
import { HelpTip } from '@photo/ui-fields';
import {
  ImagePlusIcon,
  LoaderCircleIcon,
  RotateCcwIcon,
  SearchIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  leaveEyes,
  lookForEyes,
  ownEyes,
  putEyes,
  useOpenEyes,
} from '../model/open-eyes';
import type { Someone } from '../model/people';
import type { Side } from '../model/people-parts';

/** What may show of the eyes of a photo here. */
const AMISS: Readonly<Record<EyesFound['amiss'][number], string>> = {
  turned: msg('Turned away'),
  lit: msg('Other light'),
  small: msg('Few pixels'),
  closed: msg('Eyes closed'),
};

/** The person in another photo, to be picked. */
function Choice({
  one,
  now,
  busy,
  onPick,
}: {
  one: EyesFound;
  now: boolean;
  busy: boolean;
  onPick: () => void;
}) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const { look, name, amiss } = one;
  useLayoutEffect(() => {
    const { current } = canvas;
    // Let go of meanwhile, there is nothing of it to draw.
    if (!current || !look.width) return;
    current.width = look.width;
    current.height = look.height;
    current.getContext('2d')?.drawImage(look, 0, 0);
  }, [look]);
  return (
    <li className="min-w-0">
      <button
        type="button"
        data-eyes-from={one.photo}
        aria-pressed={now}
        aria-label={t('Eyes from “{name}”', { name })}
        title={name}
        onClick={onPick}
        className="group grid w-full cursor-pointer grid-cols-1 gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative block aspect-square overflow-hidden rounded-lg border-2 border-transparent bg-foreground/5 bg-clip-padding group-hover:opacity-85 group-aria-pressed:border-brand">
          <canvas ref={canvas} className="size-full object-cover" />
          <LoaderCircleIcon
            aria-hidden="true"
            className={cn(
              'absolute top-1/2 left-1/2 size-6 -translate-1/2 animate-spin rounded-full bg-black/55 p-1 text-white motion-reduce:animate-none',
              !busy && 'invisible',
            )}
          />
        </span>
        <span className="min-h-3.5 text-center text-2xs leading-3.5 whitespace-nowrap text-muted-foreground">
          {amiss.length ? t(AMISS[amiss[0]]) : null}
        </span>
      </button>
    </li>
  );
}

/**
 * The open eyes of the one picked, from their other photos: looked for by
 * itself where the eyes here are shut, one pressed put on the face, another
 * in its place.
 */
export function OpenEyes({
  photo,
  face,
  side,
}: {
  photo: Photo;
  face: Someone;
  /** Both eyes (those that are shut), or one. */
  side: Side;
}) {
  const t = useT();
  const photoId = photo.id;
  const eyes = useOpenEyes(photo, face, side);
  const { shut, found, looked, looking, left, at, unknown, step } = eyes;
  const asks = !looked && !looking;
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current || !shut.length || !asks) return;
    begun.current = true;
    lookForEyes(photo, face);
  }, [shut.length, asks, photo, face]);
  useEffect(() => () => leaveEyes(photoId), [photoId]);
  const open = async () => {
    const files = await pickPhotoFiles();
    if (files.length && (await openBeside(files)).length) {
      lookForEyes(photo, face);
    }
  };
  const said = unknown
    ? t('This face is too small to look for in other photos.')
    : looked && !found.length
      ? t('No other photo of them has their eyes open.')
      : null;
  return (
    <section
      data-open-eyes={shut.length ? 'shut' : 'open'}
      className="grid grid-cols-1 gap-2"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <h3 className="m-0 min-w-0 flex-1 text-(length:--text-ui) font-medium whitespace-nowrap">
          {shut.length && !step
            ? t('Their eyes are closed')
            : t('Eyes from another photo')}
        </h3>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Their open eyes are taken from another photo of the same person and met with the skin round them. Only the eyes change.',
            )}
          </p>
          <p className="m-0">
            {t('A photo from the same place, seen the same way, does best.')}
          </p>
        </HelpTip>
      </div>
      <ThingCard photoId={photoId} things={['open-eyes']} />
      {found.length ? (
        <ul
          aria-label={t('Their other photos')}
          className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5 p-0"
        >
          {found.map((one) => (
            <Choice
              key={one.photo}
              one={one}
              now={eyes.from === one.photo}
              busy={eyes.busy === one.photo}
              onPick={() => void putEyes(photo, face, one, side)}
            />
          ))}
        </ul>
      ) : null}
      {said ? (
        <p
          data-no-eyes
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {said}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {asks && !shut.length ? (
          <BarChip data-find-eyes onClick={() => lookForEyes(photo, face)}>
            <SearchIcon />
            {t('Find their photos')}
          </BarChip>
        ) : null}
        {looked && left ? (
          <BarChip
            data-find-eyes="all"
            onClick={() => lookForEyes(photo, face, true)}
          >
            <SearchIcon />
            {t('Look through {count} more photos', { count: left })}
          </BarChip>
        ) : null}
        <BarChip data-eyes-open-photo onClick={() => void open()}>
          <ImagePlusIcon />
          {t('Open a photo')}
        </BarChip>
        <BarChip
          data-own-eyes
          disabled={!step}
          onClick={() => ownEyes(photoId, face)}
        >
          <RotateCcwIcon />
          {t('Their own eyes')}
        </BarChip>
      </div>
      {looking && at && at.total > 3 ? (
        <p
          role="status"
          className="m-0 text-xs text-muted-foreground tabular-nums"
        >
          {t('{done} of {total} photos', at)}
        </p>
      ) : null}
    </section>
  );
}
