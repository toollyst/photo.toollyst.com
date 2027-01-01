'use client';

import { lensProfileOf } from '@photo/doc';
import {
  cn,
  isRawPhoto,
  msg,
  ownLenses,
  type ProfileProblem,
  photoLensSaid,
  removeLens,
  rich,
  useOwnLenses,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { LensDoing } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import { Label } from '@photo/ui/components/label';
import { Spinner } from '@photo/ui/components/spinner';
import { Switch } from '@photo/ui/components/switch';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import {
  addLensFiles,
  askLens,
  dropLens,
  findLens,
  leaveLens,
  lensesLike,
  undoAnyway,
  useLensFinding,
} from '../model/lens';
import { NoiseLate } from './noise-late';
import { WhitePaper } from './white-paper';

const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

const WHY: Record<ProfileProblem, string> = {
  offline: msg(
    'The lens profiles did not load. Check the connection and try again.',
  ),
  'unknown-lens': msg(
    'The photo’s file doesn’t say which lens took it. Choose the lens.',
  ),
  'not-found': msg('There is no profile for this lens yet.'),
};

const DOINGS: Record<LensDoing, string> = {
  distortion: msg('distortion'),
  fringes: msg('color fringes'),
  vignetting: msg('vignetting'),
};

/** A moment after the last letter, so a name typed is looked for once. */
const TYPED_MS = 150;

const Link = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="underline underline-offset-2 hover:text-foreground"
  >
    {children}
  </a>
);

/** The lenses a person has added from files, each to take off, and the way to add more. */
function OwnLenses({ photoId }: { photoId: string }) {
  const t = useT();
  const lenses = useOwnLenses((s) => s.lenses);
  useEffect(() => void ownLenses(), []);
  return (
    <>
      {lenses?.length ? (
        <ul
          aria-label={t('Lenses you added')}
          className="m-0 grid max-h-28 list-none grid-cols-1 content-start overflow-y-auto p-0 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
        >
          {lenses.map(({ id, name, camera }) => (
            <li
              key={id}
              className="flex items-center justify-between gap-2 pl-2"
            >
              <span className="min-w-0 text-xs [overflow-wrap:anywhere]">
                {name}
                {camera ? (
                  <span className="text-muted-foreground"> · {camera}</span>
                ) : null}
              </span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('Remove {name}', { name })}
                onClick={() => void removeLens(id)}
                className="h-7 shrink-0 px-2.5 text-xs pointer-coarse:h-11"
              >
                {t('Remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        onClick={() => void addLensFiles(photoId)}
        className="h-7 justify-self-start px-2.5 text-xs pointer-coarse:h-11"
      >
        {t('Add lens profile files (.lcp)…')}
      </Button>
    </>
  );
}

/** What the camera did of the lens in this photo; null when it can't be told, undefined until it is read. */
function useDone(photoId: string): LensDoing[] | null | undefined {
  const [said, setSaid] = useState<{
    photoId: string;
    done: LensDoing[] | null;
  }>();
  useEffect(() => {
    let wanted = true;
    if (isRawPhoto(photoId)) return;
    void photoLensSaid(photoId).then(
      ({ done }) => wanted && setSaid({ photoId, done }),
    );
    return () => {
      wanted = false;
    };
  }, [photoId]);
  return said?.photoId === photoId ? said.done : undefined;
}

/** What a camera undid already, said where the lens is, and the way to undo it all the same. */
function DoneByCamera({
  photoId,
  done,
  isOn,
}: {
  photoId: string;
  done: readonly LensDoing[];
  isOn: boolean;
}) {
  const t = useT();
  const parts = done.map((each) => t(DOINGS[each])).join(', ');
  return (
    <div data-lens-done className="grid grid-cols-1 gap-1">
      <p className={NOTE}>
        {isOn
          ? t('Left alone, as the camera undid it already: {parts}', { parts })
          : t('The camera undid this already: {parts}', { parts })}
      </p>
      {isOn ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => undoAnyway(photoId)}
          className="h-7 justify-self-start px-2.5 text-xs pointer-coarse:h-11"
        >
          {t('Undo it all the same')}
        </Button>
      ) : null}
    </div>
  );
}

/** The lenses there are, by a part of a name; the one pressed is put on. */
function LensFinder({
  photoId,
  why,
}: {
  photoId: string;
  why: ProfileProblem | null;
}) {
  const t = useT();
  const id = useId();
  const [words, setWords] = useState('');
  /** What was found for which words; null: the list didn't come. */
  const [found, setFound] = useState<{
    words: string;
    names: string[] | null;
  } | null>(null);
  const [tries, setTries] = useState(0);
  const own = useOwnLenses((state) => state.lenses);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tried again when asked to
  useEffect(() => {
    let wanted = true;
    const timer = setTimeout(
      () =>
        lensesLike(photoId, words).then(
          (names) => wanted && setFound({ words, names }),
          () => wanted && setFound({ words, names: null }),
        ),
      words ? TYPED_MS : 0,
    );
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [photoId, words, tries, own]);
  const names = found?.names ?? [];
  const looking = found?.words !== words;
  const offline = !looking && found?.names === null;

  /** The arrows go from the words to the names and among them. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!way) return;
    const all = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'input, [data-lens]',
      ),
    ];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[at + way];
    if (at < 0 || !next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <section
      aria-label={t('Choose the lens')}
      onKeyDown={onKeyDown}
      className="grid grid-cols-1 gap-2 rounded-lg bg-foreground/5 p-2.5"
    >
      {why ? (
        <p role="status" className={cn(NOTE, 'text-foreground')}>
          {t(WHY[why])}
        </p>
      ) : null}
      <Label htmlFor={id} className="sr-only">
        {t('Name of the lens')}
      </Label>
      <Input
        id={id}
        autoFocus
        type="search"
        value={words}
        placeholder={t('Maker, focal length…')}
        onChange={(event) => setWords(event.target.value)}
        className="h-8 text-xs md:text-xs pointer-coarse:h-11 pointer-coarse:text-base"
      />
      <ul
        aria-label={t('Lenses')}
        aria-busy={looking}
        className="m-0 grid h-40 list-none grid-cols-1 content-start overflow-y-auto p-0 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        {names.map((name) => (
          <li key={name}>
            <button
              type="button"
              data-lens={name}
              onClick={() => void findLens(photoId, name)}
              className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-xs outline-none [overflow-wrap:anywhere] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11"
            >
              {name}
            </button>
          </li>
        ))}
        {names.length ? null : (
          <li className={cn(NOTE, 'grid grid-cols-1 gap-2 px-2 py-1.5')}>
            {offline ? (
              <>
                {t(WHY.offline)}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setTries(tries + 1)}
                  className="h-7 justify-self-start px-2.5 text-xs pointer-coarse:h-11"
                >
                  {t('Try again')}
                </Button>
              </>
            ) : looking ? (
              t('Looking for lenses…')
            ) : words ? (
              t('No lens has that name.')
            ) : (
              t('Type a part of its name.')
            )}
          </li>
        )}
      </ul>
      <p className={NOTE}>{t('The lenses of phones are seldom listed.')}</p>
      <OwnLenses photoId={photoId} />
      <div className="flex items-end justify-between gap-2">
        <p className={cn(NOTE, 'text-2xs')}>
          {rich(t('Lens data: {source}, {license}'), {
            source: <Link href="https://lensfun.github.io/">lensfun</Link>,
            license: (
              <Link href="https://creativecommons.org/licenses/by-sa/3.0/">
                CC BY-SA 3.0
              </Link>
            ),
          })}
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={leaveLens}
          className="h-7 px-2.5 text-xs pointer-coarse:h-11"
        >
          {t('Cancel')}
        </Button>
      </div>
    </section>
  );
}

/**
 * The photo's lens: a switch that undoes what it is known to do, the lens
 * found by the photo's file, and where it isn't, or it is another, the
 * lenses to choose from right there.
 */
export function LensLead({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const profile = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? lensProfileOf(photo) : null;
  });
  const now = useLensFinding((s) =>
    s.now?.photoId === photoId ? s.now : null,
  );
  const done = useDone(photoId);
  const change = useRef<HTMLButtonElement>(null);
  const finding = now?.stage === 'finding';
  // The lens picked, the focus goes back to where another is.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !now && document.activeElement === document.body) {
      change.current?.focus();
    }
    asked.current = !!now;
  }, [now]);
  return (
    <div data-lens-profile className="mb-3 grid grid-cols-1 gap-2">
      <div className="flex min-h-7 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <Label htmlFor={id} className="text-xs font-normal whitespace-nowrap">
          {t('Lens profile')}
        </Label>
        <span className="flex items-center gap-2">
          <Spinner
            aria-hidden
            className={cn(
              'size-3.5 motion-reduce:animate-none',
              !finding && 'invisible',
            )}
          />
          <Switch
            id={id}
            checked={!!profile || finding}
            onCheckedChange={(on) =>
              on && !finding ? void findLens(photoId) : dropLens(photoId)
            }
          />
        </span>
      </div>
      {profile ? (
        <div className="flex items-start justify-between gap-2">
          <p className={cn(NOTE, 'py-1.5 text-foreground')}>{profile.name}</p>
          <Button
            ref={change}
            size="sm"
            variant="ghost"
            onClick={() => (now ? leaveLens() : askLens(photoId))}
            className="h-7 shrink-0 px-2.5 text-xs pointer-coarse:h-11"
          >
            {t('Change…')}
          </Button>
        </div>
      ) : null}
      {profile?.told?.length ? (
        <p data-lens-told className={NOTE}>
          {t('By the lens values in the photo’s own file: {parts}', {
            parts: profile.told.map((each) => t(DOINGS[each])).join(', '),
          })}
        </p>
      ) : null}
      {now?.stage === 'asking' ? (
        <LensFinder photoId={photoId} why={now.why} />
      ) : null}
      {profile?.done?.length || (!profile && done?.length) ? (
        <DoneByCamera
          photoId={photoId}
          done={profile?.done ?? done ?? []}
          isOn={!!profile}
        />
      ) : done === null ? (
        <p className={NOTE}>
          {t('The camera may have straightened this photo already.')}
        </p>
      ) : null}
      <WhitePaper photoId={photoId} />
      <NoiseLate photoId={photoId} />
    </div>
  );
}
