'use client';

import { peopleList } from '@photo/doc';
import {
  ModelsCard,
  msg,
  useModelsNeed,
  usePeopleStore,
  useT,
  useWorksStore,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Progress } from '@photo/ui/components/progress';
import { useMemo, useState } from 'react';

import { useFaceGroups } from '../lib/use-groups';
import { searchFaces, stopFaceSearch, useFaceSearch } from '../model/search';
import { FacesDialog, type FacesShown } from './faces-dialog';
import { GroupCard, PersonCard } from './people-cards';

/** The models that find faces and tell one from another. */
const MODELS = ['faces', 'identity'];
/** Groups shown at first, and as many again each time. */
const SOME = 48;

const GRID =
  'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3 p-0';

/** How far looking for faces is, and what there is to do about it. */
function Search({ left }: { left: number }) {
  const t = useT();
  const need = useModelsNeed(MODELS);
  const { going, failed, broke } = useFaceSearch();
  if (need.state !== 'here') {
    return (
      <ModelsCard
        items={MODELS}
        words={msg(
          'Finding people needs two models on this device: {size}. Your photos stay here.',
        )}
        className="max-w-md"
      />
    );
  }
  return (
    <div className="flex min-h-11 max-w-md flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
      {going ? (
        <>
          <div className="grid min-w-40 flex-1 gap-1.5">
            <p role="status" className="m-0 tabular-nums">
              {going.total
                ? t('Looking for faces: {done} of {total}', going)
                : t('Looking for faces…')}
            </p>
            <Progress
              aria-label={t('Looking for faces…')}
              value={going.total ? (going.done / going.total) * 100 : null}
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={stopFaceSearch}
            className="pointer-coarse:h-11"
          >
            {t('Stop')}
          </Button>
        </>
      ) : (
        <>
          <p role="status" className="m-0 min-w-0 [overflow-wrap:anywhere]">
            {broke
              ? t('Looking for faces ended early. What was found is kept.')
              : failed
                ? t('{count} photos couldn’t be read now.', { count: failed })
                : left
                  ? left === 1
                    ? t('1 photo isn’t looked through yet.')
                    : t('{count} photos aren’t looked through yet.', {
                        count: left,
                      })
                  : t('Every photo is looked through.')}
          </p>
          {left ? (
            <Button
              size="sm"
              onClick={() => void searchFaces()}
              className="pointer-coarse:h-11"
            >
              {t('Look for faces')}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * Who is in the photos: the people named, and the faces not named yet, those
 * that look alike together. A name written for some, or a suggestion
 * pressed, says who they are.
 */
export function People({ onPerson }: { onPerson: (name: string) => void }) {
  const t = useT();
  const works = useWorksStore((s) => s.works);
  const people = usePeopleStore((s) => s.people);
  const groups = useFaceGroups(people);
  const [most, setMost] = useState(SOME);
  const [shown, setShown] = useState<FacesShown | null>(null);
  const left = (works ?? []).filter(
    ({ id }) => people?.scanned[id] === undefined,
  ).length;
  const named = useMemo(
    () => (people ? peopleList(people).filter(({ faces }) => faces) : []),
    [people],
  );
  if (!people) return null;
  const rest = (groups?.length ?? 0) - most;
  return (
    <div className="grid grid-cols-1 gap-8 pb-8">
      <Search left={left} />
      {named.length ? (
        <section aria-label={t('People')}>
          <ul className={GRID}>
            {named.map(({ person, works: theirs }) => (
              <PersonCard
                key={person.id}
                person={person}
                photos={theirs.length}
                people={people}
                onPhotos={() => onPerson(person.name)}
                onFaces={() => setShown({ person })}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {groups?.length ? (
        <section
          aria-label={t('Who are they?')}
          className="grid grid-cols-1 gap-3"
        >
          <h3 className="m-0 text-(length:--text-ui) font-normal whitespace-nowrap">
            {t('Who are they?')}
          </h3>
          <ul className={GRID}>
            {groups.slice(0, most).map((group) => (
              <GroupCard
                // Which faces it starts with tells it from the others.
                key={`${group.faces[0].work}:${group.faces[0].face}`}
                group={group}
                people={people}
                onFaces={() => setShown({ faces: group.faces })}
              />
            ))}
          </ul>
          {rest > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMost(most + SOME)}
              className="justify-self-center pointer-coarse:h-11"
            >
              {t('Show more ({count})', { count: rest })}
            </Button>
          ) : null}
        </section>
      ) : null}
      <FacesDialog
        shown={shown}
        people={people}
        onClose={() => setShown(null)}
      />
    </div>
  );
}
