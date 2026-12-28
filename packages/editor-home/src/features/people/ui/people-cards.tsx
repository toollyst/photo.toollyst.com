'use client';

import {
  type FaceGroup,
  type PeopleIndex,
  type Person,
  suggestedPerson,
} from '@photo/doc';
import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { CheckIcon, EllipsisIcon } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { facesOf, forgetThem, noOne, sayWho } from '../model/people';
import { FaceView } from './face';
import { RenameDialog } from './rename-dialog';
import { WhoInput } from './who-input';

const FACE = 72;
const CARD =
  'relative grid min-w-0 grid-cols-1 content-start gap-2.5 rounded-xl border border-border bg-card p-3';

function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className="absolute top-1.5 right-1.5 text-muted-foreground pointer-coarse:size-11"
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

const photosWord = (t: ReturnType<typeof useT>, count: number) =>
  count === 1 ? t('1 photo') : t('{count} photos', { count });

/** Someone named: a press shows their photos. */
export function PersonCard({
  person,
  photos,
  people,
  onPhotos,
  onFaces,
}: {
  person: Person;
  photos: number;
  people: PeopleIndex;
  onPhotos: () => void;
  onFaces: () => void;
}) {
  const t = useT();
  const [renaming, setRenaming] = useState(false);
  const face = useMemo(() => facesOf(person.id, people)[0], [person, people]);
  return (
    <li className={CARD}>
      <button
        type="button"
        onClick={onPhotos}
        className="flex min-w-0 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {face ? (
          <FaceView
            key={`${face.work}:${face.face}`}
            face={face}
            side={FACE}
            className="rounded-full"
          />
        ) : null}
        <span className="grid min-w-0 pr-8">
          <span className="text-(length:--text-ui) [overflow-wrap:anywhere]">
            {person.name}
          </span>
          <span className="text-2xs whitespace-nowrap text-faint tabular-nums">
            {photosWord(t, photos)}
          </span>
        </span>
      </button>
      <More label={t('What to do with {name}', { name: person.name })}>
        <DropdownMenuItem onClick={onPhotos}>
          {t('Show the photos')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onFaces}>
          {t('Look at the faces…')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setRenaming(true)}>
          {t('Rename…')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void forgetThem(person)}>
          {t('Forget the name')}
        </DropdownMenuItem>
      </More>
      <RenameDialog
        person={renaming ? person : null}
        people={people}
        onClose={() => setRenaming(false)}
      />
    </li>
  );
}

/** Faces that look alike and have no name yet, and who they may be. */
export function GroupCard({
  group,
  people,
  onFaces,
}: {
  group: FaceGroup;
  people: PeopleIndex;
  onFaces: () => void;
}) {
  const t = useT();
  const { faces, vector } = group;
  const maybe = useMemo(
    () => suggestedPerson(people, vector),
    [people, vector],
  );
  return (
    <li className={CARD}>
      <button
        type="button"
        onClick={onFaces}
        aria-label={t('Look at the faces…')}
        className="flex min-w-0 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <FaceView face={faces[0]} side={FACE} className="rounded-lg" />
        <span className="pr-8 text-2xs whitespace-nowrap text-faint tabular-nums">
          {faces.length === 1
            ? t('1 face')
            : t('{count} faces', { count: faces.length })}
        </span>
      </button>
      <More label={t('What to do with these faces')}>
        <DropdownMenuItem onClick={onFaces}>
          {t('Look at the faces…')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void noOne(faces)}>
          {t('Leave out: no one I know')}
        </DropdownMenuItem>
      </More>
      <WhoInput people={people} onSay={(name) => void sayWho(faces, name)} />
      {maybe ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void sayWho(faces, maybe.name)}
          className="h-auto min-h-8 justify-start text-left whitespace-normal pointer-coarse:min-h-11"
        >
          <CheckIcon aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {t('It is {name}', { name: maybe.name })}
          </span>
        </Button>
      ) : null}
    </li>
  );
}
