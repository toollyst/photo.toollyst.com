'use client';

import { type KeywordEntry, keywordEntry, keywordPath } from '@photo/doc';
import { useKeywordListStore, useT } from '@photo/editor';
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
import { Label } from '@photo/ui/components/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Switch } from '@photo/ui/components/switch';
import { useId, useState } from 'react';

import {
  askKeyword,
  changeKeyword,
  type KeywordAsk,
  useKeywordAsk,
} from '../model/keywords';

/** Changes a keyword: its name, what it is under, its synonyms, and whether exports say it. */
export function KeywordDialog() {
  const ask = useKeywordAsk((s) => s.ask);
  const [last, setLast] = useState<KeywordAsk | null>(null);
  if (ask && ask !== last) setLast(ask);
  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) askKeyword(null);
      }}
    >
      <DialogContent className="font-studio">
        {last ? (
          <Keyword key={`${last.name}/${last.parent}`} ask={last} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

const NONE: KeywordEntry[] = [];

function Keyword({ ask }: { ask: KeywordAsk }) {
  const t = useT();
  const id = useId();
  const list = useKeywordListStore((s) => s.list) ?? NONE;
  const was = ask.name ? keywordEntry(list, ask.name) : undefined;
  const [name, setName] = useState(ask.name ?? '');
  const [parent, setParent] = useState(was?.parent ?? ask.parent ?? '');
  const [synonyms, setSynonyms] = useState((was?.synonyms ?? []).join(', '));
  const [exported, setExported] = useState(!was?.private);
  const [refused, setRefused] = useState(false);
  // Not itself, nor what is under it.
  const own = ask.name?.toLowerCase();
  const parents = list
    .map((entry) => ({ name: entry.name, path: keywordPath(list, entry.name) }))
    .filter(({ path }) => !path.some((each) => each.toLowerCase() === own))
    .sort((a, b) => a.path.join('/').localeCompare(b.path.join('/')));
  // One the photos alone say can be under another too, put in the list by it.
  if (
    parent &&
    !parents.some((each) => each.name.toLowerCase() === parent.toLowerCase())
  ) {
    parents.push({ name: parent, path: [parent] });
  }

  const save = async () => {
    const clean = name.trim();
    if (!clean) return;
    const taken = keywordEntry(list, clean);
    if (taken && taken !== was) {
      setRefused(true);
      return;
    }
    askKeyword(null);
    await changeKeyword(ask.name ?? clean, {
      ...(ask.name && ask.name !== clean ? { rename: clean } : {}),
      parent: parent || null,
      synonyms: synonyms
        .split(',')
        .map((each) => each.trim())
        .filter(Boolean),
      private: !exported,
    });
  };

  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {ask.name ? t('Change the keyword') : t('New keyword')}
        </DialogTitle>
        <DialogDescription>
          {ask.name
            ? t('Another name goes on every photo tagged with it.')
            : t('A photo tagged with it is found by what it is under, too.')}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-1.5">
        <Label htmlFor={`${id}-name`}>{t('Name')}</Label>
        <Input
          id={`${id}-name`}
          autoFocus
          value={name}
          aria-invalid={refused || undefined}
          aria-describedby={refused ? `${id}-taken` : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setRefused(false);
          }}
          className="pointer-coarse:h-11"
        />
        {refused ? (
          <p
            id={`${id}-taken`}
            role="alert"
            className="m-0 text-xs text-destructive"
          >
            {t('There is a keyword by that name already.')}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <Label htmlFor={`${id}-under`}>{t('Under')}</Label>
        <NativeSelect
          id={`${id}-under`}
          value={parent}
          onChange={(event) => setParent(event.target.value)}
          className="w-full pointer-coarse:h-11"
        >
          <NativeSelectOption value="">{t('Nothing')}</NativeSelectOption>
          {parents.map((each) => (
            <NativeSelectOption key={each.name} value={each.name}>
              {each.path.join(' › ')}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <Label htmlFor={`${id}-synonyms`}>{t('Also called')}</Label>
        <Input
          id={`${id}-synonyms`}
          value={synonyms}
          placeholder={t('Separated by commas')}
          onChange={(event) => setSynonyms(event.target.value)}
          className="pointer-coarse:h-11"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-export`}>{t('Written in exported files')}</Label>
        <Switch
          id={`${id}-export`}
          checked={exported}
          onCheckedChange={setExported}
        />
      </div>
      <DialogFooter>
        <Button
          type="submit"
          disabled={!name.trim()}
          className="pointer-coarse:h-11"
        >
          {ask.name ? t('Save') : t('Create')}
        </Button>
      </DialogFooter>
    </form>
  );
}
