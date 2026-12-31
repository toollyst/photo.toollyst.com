'use client';

import {
  CLOCKS,
  type GeoPoint,
  type LibraryItem,
  placeOf,
  takenOf,
} from '@photo/doc';
import {
  createCollection,
  renameCollection,
  setSmartCollection,
  shortenMiddle,
  translate,
  useLocale,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Switch } from '@photo/ui/components/switch';
import { toast } from '@photo/ui/components/toast';
import { HelpTip, NumberInput, ValueSlider } from '@photo/ui-fields';
import { type ReactNode, useId } from 'react';

import { noticeName } from '../../../shared/lib/narrow';
import {
  type MapSaving,
  type MapTrack,
  savePlace,
  useMap,
} from '../../../shared/model/map';
import { kept } from '../../../shared/model/marks';
import { placeByTrack } from '../model/place';

/** What is being done on the map, in words and controls: over it, or under it where it is small. */
function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="grid w-full grid-cols-1 gap-3 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-float"
    >
      {children}
    </section>
  );
}

/** "UTC+5:45". */
function clockWord(minutes: number): string {
  const all = Math.abs(minutes);
  const rest = all % 60;
  return `UTC${minutes < 0 ? '−' : '+'}${Math.floor(all / 60)}${
    rest ? `:${String(rest).padStart(2, '0')}` : ''
  }`;
}

/** The clock of a zone nearest to this one, and the minutes it is off by. */
function partsOf(clock: number) {
  const zone = CLOCKS.reduce((best, each) =>
    Math.abs(each - clock) < Math.abs(best - clock) ? each : best,
  );
  return { zone, off: clock - zone };
}

/** A track before photos are placed by it: the camera's clock, and how many are on it. */
export function TrackCard({
  track,
  items,
  placed,
}: {
  track: MapTrack;
  /** The photos it is asked for. */
  items: readonly LibraryItem[];
  /** Where it puts them. */
  placed: ReadonlyMap<string, GeoPoint>;
}) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const { zone, off } = partsOf(track.clock);
  const change = (next: Partial<MapTrack>) =>
    useMap.setState({ track: { ...track, ...next } });
  // On the camera's clock, as the photos say theirs.
  const when = (at: number) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(at + track.clock * 60_000);
  const asked = track.replace
    ? items.length
    : items.filter(({ info, file }) => !placeOf(info, file)).length;
  const untimed = items.filter(
    ({ info, file }) => takenOf(info, file) === null,
  ).length;
  return (
    <Card label={t('Place by a track')}>
      <div className="grid grid-cols-1 gap-0.5">
        <h3 className="m-0 text-(length:--text-ui) font-medium [overflow-wrap:anywhere]">
          {track.names.length === 1
            ? shortenMiddle(track.names[0])
            : t('{count} tracks', { count: track.names.length })}
        </h3>
        <p className="m-0 text-2xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
          {when(track.points[0].at)} –{' '}
          {when(track.points[track.points.length - 1].at)}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <span className="flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground">
          {t('The camera’s clock')}
          <HelpTip label={t('What this clock is')}>
            {t(
              'A track keeps world time, a camera the time it was set to. The dots move as you change it.',
            )}
          </HelpTip>
        </span>
        <div className="flex items-center gap-2">
          <NativeSelect
            size="sm"
            aria-label={t('The camera’s time zone')}
            value={String(zone)}
            onChange={(event) =>
              change({ clock: Number(event.target.value) + off })
            }
          >
            {CLOCKS.map((each) => (
              <NativeSelectOption key={each} value={String(each)}>
                {clockWord(each)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NumberInput
            label={t('Minutes the camera was fast')}
            unit={t('min')}
            min={-90}
            max={90}
            value={off}
            onChange={(minutes) =>
              change({ clock: zone + Math.round(minutes) })
            }
            className="w-20"
          />
        </div>
      </div>
      <label
        htmlFor={id}
        className="flex items-center gap-2 text-xs pointer-coarse:min-h-11"
      >
        <Switch
          id={id}
          size="sm"
          checked={track.replace}
          onCheckedChange={(replace) => change({ replace })}
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {t('Those with a place too')}
        </span>
      </label>
      <p
        role="status"
        className="m-0 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
      >
        {t('{count} of {total} photos were taken on it.', {
          count: placed.size,
          total: asked,
        })}
        {untimed
          ? ` ${t('{count} don’t say when they were taken.', { count: untimed })}`
          : ''}
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => useMap.setState({ track: null })}
          className="pointer-coarse:h-11"
        >
          {t('Cancel')}
        </Button>
        <Button
          size="sm"
          disabled={!placed.size}
          onClick={() => placeByTrack(placed)}
          className="pointer-coarse:h-11"
        >
          {t('Place them')}
        </Button>
      </div>
    </Card>
  );
}

/** From a doorway to a country, in km. */
export const FURTHEST = 1000;
const REACH = { least: 0.05, most: FURTHEST };
const STEPS = 200;

const kmWord = (km: number) =>
  km < 1 ? `${Math.round(km * 1000)} m` : `${Number(km.toPrecision(2))} km`;

/** A place being kept: its name, and how far round the middle of the map it goes. */
export function SaveCard({ saving }: { saving: MapSaving }) {
  const t = useT();
  const change = (next: Partial<MapSaving>) =>
    useMap.setState({ saving: { ...saving, ...next } });
  const name = saving.name.trim();
  const save = () => {
    const { view } = useMap.getState();
    if (!name || !view) return;
    const near = {
      latitude: view.latitude,
      longitude: view.longitude,
      km: saving.km,
    };
    savePlace(null);
    void kept(
      (saving.id
        ? setSmartCollection(saving.id, { near }).then(() =>
            renameCollection(saving.id as string, name),
          )
        : createCollection(name, { smart: { near } })
      ).then(() =>
        toast.add({
          type: 'success',
          title: translate('{name} is kept', { name: noticeName(name) }),
          description: translate(
            'It is among the collections. Photos taken there come to it.',
          ),
        }),
      ),
    );
  };
  return (
    <Card label={saving.id ? t('Change the place') : t('Keep this place')}>
      <form
        className="grid grid-cols-1 gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Input
          autoFocus
          aria-label={t('Name')}
          placeholder={t('What it is called')}
          value={saving.name}
          onChange={(event) => change({ name: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            savePlace(null);
          }}
          className="pointer-coarse:h-11"
        />
        <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-2">
          <ValueSlider
            aria-label={t('How far round it goes')}
            min={0}
            max={STEPS}
            value={[
              Math.round(
                (Math.log(saving.km / REACH.least) /
                  Math.log(REACH.most / REACH.least)) *
                  STEPS,
              ),
            ]}
            onValueChange={(value) => {
              const at = Number([value].flat()[0]) / STEPS;
              const km = REACH.least * (REACH.most / REACH.least) ** at;
              const { view } = useMap.getState();
              // As much of the map as it needs.
              if (view) {
                savePlace({ ...saving, km }, view);
              }
            }}
          />
          <span className="text-right text-xs text-muted-foreground tabular-nums">
            {kmWord(saving.km)}
          </span>
        </div>
        <p className="m-0 text-2xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Move the map until the ring is where you want it.')}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => savePlace(null)}
            className="pointer-coarse:h-11"
          >
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!name}
            className="pointer-coarse:h-11"
          >
            {t('Save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
