'use client';

import { isHand, WATCH_SETTINGS, type WatchSettings } from '@photo/doc';
import {
  allowWatched,
  developPresets,
  setWatched,
  unwatchFolder,
  useCollectionsStore,
  useT,
  useWatchedStore,
  useWatchStates,
  watchFolder,
} from '@photo/editor';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { Switch } from '@photo/ui/components/switch';
import { ValueSlider } from '@photo/ui-fields';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { kept } from '../../../shared/model/marks';
import { collectionHere, endWatchAsk, useWatchAsk } from '../model/watched';

const NONE = '';

/** A folder to watch, or one watched: how the photos that come there come in. */
export function WatchDialog() {
  const { adding, id } = useWatchAsk();
  const watched = useWatchedStore((s) =>
    s.watched?.find((each) => each.id === id),
  );
  return (
    <Dialog
      open={!!adding || !!watched}
      onOpenChange={(open) => {
        if (!open) endWatchAsk();
      }}
    >
      <DialogContent className="max-h-[90svh] scrollbar-thin overflow-y-auto font-studio scrollbar-thumb-border scrollbar-track-transparent sm:max-w-md">
        {adding || watched ? (
          <WatchForm
            key={adding?.folder.id ?? id}
            id={watched?.id ?? null}
            folder={adding?.folder ?? watched?.folder ?? { id: '', name: '' }}
            photos={adding?.photos ?? 0}
            start={
              watched ?? { ...WATCH_SETTINGS, collection: collectionHere() }
            }
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function usePresets() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    void developPresets().then(
      (all) => setNames(all.map(({ name }) => name)),
      () => {},
    );
  }, []);
  return names;
}

function WatchForm({
  id,
  folder,
  photos,
  start,
}: {
  /** Null while it isn't watched yet. */
  id: string | null;
  folder: { id: string; name: string };
  /** How many are in it as it is added. */
  photos: number;
  start: WatchSettings;
}) {
  const t = useT();
  const field = useId();
  const presets = usePresets();
  const collections = (useCollectionsStore((s) => s.collections) ?? []).filter(
    isHand,
  );
  const state = useWatchStates((s) => (id ? s.states[id]?.state : undefined));
  const [bring, setBring] = useState(true);
  const [on, setOn] = useState(start.on);
  const [subfolders, setSubfolders] = useState(start.subfolders);
  const [preset, setPreset] = useState(start.preset ?? NONE);
  const [amount, setAmount] = useState(start.amount);
  const [collection, setCollection] = useState(start.collection ?? NONE);
  const [keywords, setKeywords] = useState(start.keywords.join(', '));

  const keep = () => {
    const settings: WatchSettings = {
      on,
      subfolders,
      preset: preset || null,
      amount,
      collection: collection || null,
      keywords: keywords
        .split(/[,\n]/)
        .map((word) => word.trim())
        .filter(Boolean),
    };
    endWatchAsk();
    void kept(
      id
        ? setWatched(id, settings)
        : watchFolder(folder, { ...settings, bring }),
    );
  };
  // One kept but gone since still says its name.
  const named = (value: string, among: readonly string[]) =>
    value && !among.includes(value) ? [value, ...among] : among;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="[overflow-wrap:anywhere]">
          {id ? folder.name : t('Watch {folder}', { folder: folder.name })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'Photos that come to this folder show in Recent by themselves. The files stay where they are.',
          )}
        </DialogDescription>
      </DialogHeader>
      {id && state && state !== 'here' ? (
        <div className="flex items-center gap-3">
          <p
            role="status"
            className="m-0 min-w-0 flex-1 text-xs [overflow-wrap:anywhere]"
          >
            {state === 'missing'
              ? t('The folder isn’t there now. It is looked for again.')
              : t('The browser asks again before it reads the folder.')}
          </p>
          {state === 'needs-permission' ? (
            <Button
              variant="secondary"
              onClick={() => void allowWatched(id)}
              className="pointer-coarse:h-11"
            >
              {t('Allow')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4">
        {id ? (
          <Switched
            id={`${field}-on`}
            label={t('Watch it')}
            on={on}
            set={setOn}
          />
        ) : photos ? (
          <Switched
            id={`${field}-bring`}
            label={
              photos === 1
                ? t('Bring in the 1 photo there now')
                : t('Bring in the {count} photos there now', { count: photos })
            }
            on={bring}
            set={setBring}
          />
        ) : null}
        <Switched
          id={`${field}-subfolders`}
          label={t('Subfolders too')}
          on={subfolders}
          set={setSubfolders}
        />
        <Chosen
          id={`${field}-collection`}
          label={t('Collection')}
          value={collection}
          set={setCollection}
          options={collections.map((each) => ({
            value: each.id,
            name: each.name,
          }))}
        />
        <div className="grid grid-cols-1 gap-2">
          <Chosen
            id={`${field}-preset`}
            label={t('Preset')}
            value={preset}
            set={setPreset}
            options={named(preset, presets).map((name) => ({
              value: name,
              name,
            }))}
          />
          {preset ? (
            <div className="flex items-center gap-3">
              <ValueSlider
                aria-label={t('Amount')}
                min={0}
                max={200}
                value={[amount]}
                onValueChange={(value) => setAmount(Number([value].flat()[0]))}
              />
              <span className="w-[4ch] text-right text-xs tabular-nums">
                {amount}
              </span>
            </div>
          ) : null}
        </div>
        <Field id={`${field}-keywords`} label={t('Keywords')}>
          <Input
            id={`${field}-keywords`}
            value={keywords}
            placeholder={t('trip, paris')}
            onChange={(event) => setKeywords(event.target.value)}
            className="pointer-coarse:h-11"
          />
        </Field>
      </div>
      <DialogFooter>
        {id ? (
          <Button
            variant="ghost"
            onClick={() => {
              endWatchAsk();
              void kept(unwatchFolder(id));
            }}
            className="sm:mr-auto pointer-coarse:h-11"
          >
            {t('Stop watching')}
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={endWatchAsk}
            className="pointer-coarse:h-11"
          >
            {t('Cancel')}
          </Button>
        )}
        <Button onClick={keep} className="pointer-coarse:h-11">
          {id ? t('Done') : t('Watch')}
        </Button>
      </DialogFooter>
    </>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <Label htmlFor={id} className="font-normal whitespace-nowrap">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Switched({
  id,
  label,
  on,
  set,
}: {
  id: string;
  label: string;
  on: boolean;
  set: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2 pointer-coarse:min-h-11">
      <Label htmlFor={id} className="flex-1 font-normal">
        {label}
      </Label>
      <Switch id={id} checked={on} onCheckedChange={set} />
    </div>
  );
}

function Chosen({
  id,
  label,
  value,
  set,
  options,
}: {
  id: string;
  label: string;
  value: string;
  set: (value: string) => void;
  options: readonly { value: string; name: string }[];
}) {
  const t = useT();
  const none = t('None');
  return (
    <Field id={id} label={label}>
      <Select value={value} onValueChange={(next) => set(String(next ?? NONE))}>
        <SelectTrigger id={id} className="w-full pointer-coarse:h-11!">
          <SelectValue>
            {(chosen: string) =>
              options.find((each) => each.value === chosen)?.name ?? none
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{none}</SelectItem>
          {options.map((each) => (
            <SelectItem key={each.value} value={each.value}>
              {each.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
