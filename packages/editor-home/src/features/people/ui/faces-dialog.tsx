'use client';

import type { PeopleIndex, Person } from '@photo/doc';
import { cn, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { CheckIcon } from 'lucide-react';
import { useState } from 'react';

import type { Face } from '../lib/face-pictures';
import { facesOf, noOne, notThem, sayWho } from '../model/people';
import { FaceView } from './face';
import { WhoInput } from './who-input';

/** Whose faces are looked at one by one: someone's, or some no one has named. */
export type FacesShown = { person: Person } | { faces: Face[] };

const SIDE = 80;
const keyOf = ({ work, face }: Face) => `${work}:${face}`;

/** Faces one by one, to put right what the app took them for. */
export function FacesDialog({
  shown,
  people,
  onClose,
}: {
  shown: FacesShown | null;
  people: PeopleIndex;
  onClose: () => void;
}) {
  // What was shown stays as the dialog goes away.
  const [last, setLast] = useState(shown);
  if (shown && shown !== last) setLast(shown);
  return (
    <Dialog
      open={shown !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex max-h-[min(44rem,calc(100svh-2rem))] flex-col font-studio sm:max-w-xl">
        {last ? <Faces shown={last} people={people} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Faces({
  shown,
  people,
  onClose,
}: {
  shown: FacesShown;
  people: PeopleIndex;
  onClose: () => void;
}) {
  const t = useT();
  const person = 'person' in shown ? shown.person : null;
  // As they were when it opened: none goes from under the finger.
  const [faces] = useState<Face[]>(() =>
    'person' in shown ? facesOf(shown.person.id, people) : shown.faces,
  );
  // Of faces alike, all but a few are the one; of someone's, a few aren't.
  const [on, setOn] = useState<ReadonlySet<string>>(
    () => new Set(person ? [] : faces.map(keyOf)),
  );
  const chosen = faces.filter((face) => on.has(keyOf(face)));
  const done = (what: Promise<unknown>) => {
    void what;
    onClose();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle className="[overflow-wrap:anywhere]">
          {person ? person.name : t('Who are they?')}
        </DialogTitle>
        <DialogDescription>
          {person
            ? t('Select the faces that are someone else.')
            : t('Take off the faces that are someone else.')}
        </DialogDescription>
      </DialogHeader>
      <ul className="-mx-1 my-0 grid min-h-0 flex-1 scrollbar-thin list-none grid-cols-[repeat(auto-fill,minmax(80px,1fr))] justify-items-center gap-2 overflow-y-auto p-1 scrollbar-thumb-border scrollbar-track-transparent">
        {faces.map((face, i) => {
          const isOn = on.has(keyOf(face));
          return (
            <li key={keyOf(face)}>
              <button
                type="button"
                aria-pressed={isOn}
                aria-label={t('Face {number}', { number: i + 1 })}
                onClick={() => {
                  const next = new Set(on);
                  if (!next.delete(keyOf(face))) next.add(keyOf(face));
                  setOn(next);
                }}
                className="relative block overflow-hidden rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <FaceView
                  face={face}
                  side={SIDE}
                  className={cn(!person && !isOn && 'opacity-35')}
                />
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-1 right-1 grid size-5 place-items-center rounded-full border-[1.5px] border-white bg-black/35 text-transparent',
                    isOn && 'border-brand bg-brand text-brand-foreground',
                  )}
                >
                  <CheckIcon className="size-3.5" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {/* What is chosen, and what may be said of it. */}
      <div className="grid grid-cols-1 gap-2">
        <p
          role="status"
          className="m-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {t('{count} of {total} selected', {
            count: chosen.length,
            total: faces.length,
          })}
        </p>
        <WhoInput
          people={people}
          onSay={(name) => {
            if (chosen.length) done(sayWho(chosen, name));
          }}
        />
        <div className="flex flex-wrap gap-2">
          {person ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={!chosen.length}
              onClick={() => done(notThem(chosen, person))}
              className="pointer-coarse:h-11"
            >
              {t('I don’t know who')}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            disabled={!chosen.length}
            onClick={() => done(noOne(chosen))}
            className="pointer-coarse:h-11"
          >
            {t('Leave out: no one I know')}
          </Button>
        </div>
      </div>
    </>
  );
}
