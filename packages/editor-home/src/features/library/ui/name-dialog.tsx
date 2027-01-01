'use client';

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

import { askName, type NameAsk, named, useNameAsk } from '../model/collections';

/** Asks what a collection is called: a new one, or another name for one. */
export function NameDialog() {
  const ask = useNameAsk((s) => s.ask);
  // What was asked stays as the dialog goes away.
  const [last, setLast] = useState<NameAsk | null>(null);
  if (ask && ask !== last) setLast(ask);
  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) askName(null);
      }}
    >
      <DialogContent className="font-studio">
        {last ? <Name key={keyOf(last)} ask={last} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const keyOf = (ask: NameAsk) =>
  'rename' in ask
    ? ask.rename.id
    : typeof ask.make === 'string'
      ? ask.make
      : 'hand';

function Name({ ask }: { ask: NameAsk }) {
  const t = useT();
  const [name, setName] = useState('rename' in ask ? ask.rename.name : '');
  const count =
    'make' in ask && typeof ask.make === 'object' ? ask.make.works.length : 0;
  const title =
    'rename' in ask
      ? t('Rename the collection')
      : ask.make === 'smart'
        ? t('Keep the filter as a collection')
        : ask.make === 'set'
          ? t('New set of collections')
          : t('New collection');
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        askName(null);
        void named(ask, name);
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {'rename' in ask
            ? t('Its photos stay as they are.')
            : ask.make === 'smart'
              ? t('Photos the filter finds are in it, those to come too.')
              : ask.make === 'set'
                ? t('It holds collections, and other sets.')
                : count === 1
                  ? t('The photo selected goes in it.')
                  : count
                    ? t('The {count} photos selected go in it.', { count })
                    : t('Put photos in it from their menu.')}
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
          disabled={!name.trim()}
          className="pointer-coarse:h-11"
        >
          {'rename' in ask ? t('Rename') : t('Create')}
        </Button>
      </DialogFooter>
    </form>
  );
}
