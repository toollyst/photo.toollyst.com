'use client';

import type { PeopleIndex, Person } from '@photo/doc';
import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import { useState } from 'react';

import { renameThem } from '../model/people';

/** Another name for a person; the name of another makes them one. */
export function RenameDialog({
  person,
  people,
  onClose,
}: {
  person: Person | null;
  people: PeopleIndex;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={person !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="font-studio">
        {person ? (
          <Rename person={person} people={people} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Rename({
  person,
  people,
  onClose,
}: {
  person: Person;
  people: PeopleIndex;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(person.name);
  const clean = name.trim();
  const other = people.people.find(
    (each) =>
      each.id !== person.id && each.name.toLowerCase() === clean.toLowerCase(),
  );
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!clean) return;
        onClose();
        void renameThem(person, clean);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Rename')}</DialogTitle>
        <DialogDescription>
          {other
            ? t('There is a {name} already: they become one person.', {
                name: other.name,
              })
            : t('Their photos are found by the new name.')}
        </DialogDescription>
      </DialogHeader>
      <Input
        autoFocus
        aria-label={t('Name')}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="pointer-coarse:h-11"
      />
      <DialogFooter>
        <Button
          type="submit"
          disabled={!clean || clean === person.name}
          className="pointer-coarse:h-11"
        >
          {other ? t('Make them one') : t('Rename')}
        </Button>
      </DialogFooter>
    </form>
  );
}
