'use client';

import {
  type CaptureTimeChange,
  captureTimes,
  type InfoChange,
  shownTaken,
} from '@photo/doc';
import {
  saveMetadataPreset,
  translate,
  useLocale,
  useT,
  useWorksStore,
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
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { toast } from '@photo/ui/components/toast';
import { NumberInput } from '@photo/ui-fields';
import { type ReactNode, useState } from 'react';

import { noticeName } from '../../../shared/lib/narrow';
import { changedWords, sayEach } from '../../../shared/model/say';
import { takenText } from '../lib/facts';
import { askInfo, useInfoAsk } from '../model/asks';
import { PlaceForm } from './place-form';

/** What the info panel asks: when and where photos were taken, and what to call a preset. */
export function InfoDialogs() {
  const ask = useInfoAsk((s) => s.ask);
  // What was asked stays as the dialog goes away.
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) setLast(ask);
  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) askInfo(null);
      }}
    >
      <DialogContent className="font-studio">
        {!last ? null : 'taken' in last ? (
          <Taken ids={last.taken} />
        ) : 'place' in last ? (
          <PlaceForm key={last.place.join()} ids={last.place} />
        ) : (
          <PresetName change={last.preset} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PresetName({ change }: { change: InfoChange }) {
  const t = useT();
  const [name, setName] = useState('');
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        askInfo(null);
        const kept = saveMetadataPreset(name, change);
        toast.add(
          kept
            ? {
                type: 'success',
                title: translate('{name} is kept', {
                  name: noticeName(kept.name),
                }),
              }
            : {
                type: 'error',
                title: translate('Couldn’t save your work'),
                description: translate('Try again.'),
              },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Keep what is said here')}</DialogTitle>
        <DialogDescription>
          {t(
            'Its texts and keywords go on other photos from Presets. One by the same name is replaced.',
          )}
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
          {t('Save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

type Way = 'to' | 'shift' | 'revert';

function Choice({ way, children }: { way: Way; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the radio is in it
    <label className="flex items-center gap-2.5 text-(length:--text-ui) whitespace-nowrap pointer-coarse:min-h-11">
      <RadioGroupItem value={way} />
      {children}
    </label>
  );
}

/** Puts right when photos were taken: the first set and the rest moved as much, all moved, or as the camera said. */
function Taken({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const locale = useLocale();
  // As they were when it was asked.
  const [items] = useState(() => {
    const all = new Map(
      (useWorksStore.getState().works ?? []).map((work) => [work.id, work]),
    );
    return ids.flatMap((each) => all.get(each) ?? []);
  });
  const first = items[0];
  const was = first && shownTaken(first.info, first.file);
  const [way, setWay] = useState<Way>('to');
  const [to, setTo] = useState(was ?? '');
  const [hours, setHours] = useState(0);
  // A minute with no seconds is said without them.
  const time = /T\d\d:\d\d$/.test(to) ? `${to}:00` : to.slice(0, 19);
  const change: CaptureTimeChange =
    way === 'to'
      ? { to: time }
      : way === 'shift'
        ? { shift: hours * 60 }
        : { revert: true };
  const times = new Map(
    [...captureTimes(items, change)].filter(([each, taken]) => {
      const item = items.find((one) => one.id === each);
      return (
        way === 'revert' || (item && shownTaken(item.info, item.file) !== taken)
      );
    }),
  );
  const next = first && times.get(first.id);
  const shown =
    way === 'revert' ? first?.file?.taken : (next ?? was ?? undefined);
  const some = items.length > 1;
  const canRevert = items.some(({ info }) => info.taken);
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!times.size) return;
        askInfo(null);
        void sayEach(
          new Map([...times].map(([each, taken]) => [each, { taken }])),
          changedWords(times.size),
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('When it was taken')}</DialogTitle>
        <DialogDescription>
          {t(
            'For a camera whose clock was wrong. The file itself stays as it is.',
          )}
        </DialogDescription>
      </DialogHeader>
      <RadioGroup
        aria-label={t('How to change it')}
        value={way}
        onValueChange={(value) => setWay(value as Way)}
        className="gap-2"
      >
        <Choice way="to">
          {some ? t('Set the first, move the rest as much') : t('Set it')}
        </Choice>
        {was || items.some(({ info, file }) => shownTaken(info, file)) ? (
          <Choice way="shift">{t('Move by hours')}</Choice>
        ) : null}
        {canRevert ? (
          <Choice way="revert">{t('As the camera said')}</Choice>
        ) : null}
      </RadioGroup>
      {/* As high whichever way it goes. */}
      <div className="grid min-h-9 content-center pointer-coarse:min-h-11">
        {way === 'to' ? (
          <Input
            type="datetime-local"
            step={1}
            aria-label={t('Taken')}
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="tabular-nums pointer-coarse:h-11"
          />
        ) : way === 'shift' ? (
          <NumberInput
            label={t('Hours')}
            value={hours}
            min={-1e6}
            max={1e6}
            step={0.25}
            onChange={setHours}
          />
        ) : null}
      </div>
      <p
        role="status"
        className="m-0 min-h-8 text-xs text-muted-foreground tabular-nums"
      >
        {was ? takenText(was, locale) : t('Not known')} →{' '}
        {shown ? takenText(shown, locale) : t('Not known')}
      </p>
      <DialogFooter>
        <Button
          type="submit"
          disabled={!times.size}
          className="pointer-coarse:h-11"
        >
          {times.size > 1
            ? t('Change {count} photos', { count: times.size })
            : t('Change')}
        </Button>
      </DialogFooter>
    </form>
  );
}
