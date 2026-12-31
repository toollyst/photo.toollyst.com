'use client';

import {
  type ColorLabel,
  type Flag,
  type GeoPoint,
  type LibraryFacet,
  type LibraryFacets,
  monthTaken,
} from '@photo/doc';
import { cn, useCollectionsStore, useLocale, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { CheckIcon, FlagIcon, FlagOffIcon, StarIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { keptPlace } from '../../../shared/lib/kept-place';
import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import { askName, keepSmart } from '../model/collections';
import {
  clearFilter,
  filterLibrary,
  rulesOn,
  smartFilter,
  useLibrary,
} from '../model/library';

const TILE =
  'h-8 min-w-8 rounded-lg px-2 text-xs whitespace-nowrap pointer-coarse:h-11 pointer-coarse:min-w-11';

/** One rule: what it goes by, and its choices. */
function Rule({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset's legend can't sit beside its choices
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <span id={id} className="text-xs whitespace-nowrap text-muted-foreground">
        {name}
      </span>
      {children}
    </div>
  );
}

/** What there is of something, each with how many photos have it: one of them, or any number. */
function Choices({
  facets,
  chosen,
  onChoose,
  wordOf = (value) => value,
}: {
  facets: readonly (Omit<LibraryFacet, 'count'> & { count?: number })[];
  chosen: readonly string[];
  onChoose: (value: string) => void;
  wordOf?: (value: string) => string;
}) {
  return (
    <ul className="m-0 flex max-h-40 list-none scrollbar-thin flex-col overflow-y-auto p-0 scrollbar-thumb-border scrollbar-track-transparent">
      {facets.map(({ value, count }) => {
        const isOn = chosen.includes(value);
        return (
          <li key={value}>
            <button
              type="button"
              aria-pressed={isOn}
              onClick={() => onChoose(value)}
              className="flex min-h-7 w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-(length:--text-ui) outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              <CheckIcon
                aria-hidden
                className={cn('size-3.5 shrink-0', !isOn && 'invisible')}
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {wordOf(value)}
              </span>
              <span className="text-2xs text-faint tabular-nums">{count}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const nearKey = ({ latitude, longitude, km }: GeoPoint & { km: number }) =>
  `${latitude} ${longitude} ${km}`;

/** "September 2026", in the reader's language. */
const monthWord = (month: string, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(monthTaken(month).takenFrom);

/**
 * What Home's photos are filtered by: stars, flags, labels, what is done to
 * them, and what they have among them: their months, cameras and keywords.
 */
export function FilterPanel({ facets }: { facets: LibraryFacets }) {
  const t = useT();
  const locale = useLocale();
  const filter = useLibrary((s) => s.filter);
  const edits = useLibrary((s) => s.edits);
  const canKeep = useLibrary((s) => smartFilter(s) !== null);
  const month = facets.months.find(
    ({ value }) => monthTaken(value).takenFrom === filter.takenFrom,
  )?.value;
  const { near } = filter;
  const collections = useCollectionsStore((s) => s.collections);
  // The places kept, by name; one asked for some other way, by where it is.
  const places = new Map(
    (collections ?? []).flatMap((collection) => {
      const place = keptPlace(collection);
      return place ? [[nearKey(place), { name: collection.name, place }]] : [];
    }),
  );
  if (near && !places.has(nearKey(near))) {
    const { latitude, longitude, km } = near;
    places.set(nearKey(near), {
      name: t('Within {km} km of {place}', {
        km: Number(km.toPrecision(2)),
        place: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
      }),
      place: near,
    });
  }
  const marks: { value: Flag | 'none'; word: string; icon?: ReactNode }[] = [
    { value: 'pick', word: t('Picks'), icon: <FlagIcon /> },
    { value: 'none', word: t('No flag') },
    { value: 'reject', word: t('Rejects'), icon: <FlagOffIcon /> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <Rule name={t('Stars, at least')}>
        <ToggleGroup
          value={filter.minRating ? [String(filter.minRating)] : []}
          onValueChange={([value]) =>
            filterLibrary({ minRating: value ? Number(value) : undefined })
          }
          className="gap-1"
        >
          {[1, 2, 3, 4, 5].map((rating) => (
            <ToggleGroupItem
              key={rating}
              value={String(rating)}
              aria-label={t(STAR_WORDS[rating])}
              className={cn(TILE, 'gap-0.5 tabular-nums')}
            >
              {rating}
              <StarIcon aria-hidden className="size-3" />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Rule>
      <Rule name={t('Flag')}>
        <ToggleGroup
          multiple
          value={filter.flags ?? []}
          onValueChange={(flags) =>
            filterLibrary({ flags: flags as (Flag | 'none')[] })
          }
          className="gap-1"
        >
          {marks.map(({ value, word, icon }) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className={cn(TILE, 'gap-1.5')}
            >
              {icon}
              {word}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Rule>
      {facets.labels.length || filter.labels ? (
        <Rule name={t('Label')}>
          <ToggleGroup
            multiple
            value={filter.labels ?? []}
            onValueChange={(labels) =>
              filterLibrary({ labels: labels as ColorLabel[] })
            }
            className="gap-1"
          >
            {facets.labels.map(({ value }) => (
              <ToggleGroupItem
                key={value}
                value={value}
                aria-label={t(LABELS[value].word)}
                className={TILE}
              >
                <span
                  aria-hidden
                  className={cn('size-3 rounded-full', LABELS[value].className)}
                />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Rule>
      ) : null}
      <Rule name={t('Layers')}>
        <ToggleGroup
          value={
            filter.edited === undefined ? [] : [filter.edited ? 'yes' : 'no']
          }
          onValueChange={([value]) =>
            filterLibrary({ edited: value ? value === 'yes' : undefined })
          }
          className="gap-1"
        >
          <ToggleGroupItem value="yes" className={TILE}>
            {t('Edited')}
          </ToggleGroupItem>
          <ToggleGroupItem value="no" className={TILE}>
            {t('Not edited')}
          </ToggleGroupItem>
        </ToggleGroup>
      </Rule>
      {facets.months.length ? (
        <Rule name={t('Taken in')}>
          <Choices
            facets={facets.months}
            chosen={month ? [month] : []}
            onChoose={(value) =>
              filterLibrary(
                value === month
                  ? { takenFrom: undefined, takenTo: undefined }
                  : monthTaken(value),
              )
            }
            wordOf={(value) => monthWord(value, locale)}
          />
        </Rule>
      ) : null}
      <Rule name={t('Place')}>
        <ToggleGroup
          value={
            filter.located === undefined ? [] : [filter.located ? 'yes' : 'no']
          }
          onValueChange={([value]) =>
            filterLibrary({ located: value ? value === 'yes' : undefined })
          }
          className="gap-1"
        >
          <ToggleGroupItem value="yes" className={TILE}>
            {t('Has one')}
          </ToggleGroupItem>
          <ToggleGroupItem value="no" className={TILE}>
            {t('No place')}
          </ToggleGroupItem>
        </ToggleGroup>
        {places.size ? (
          <Choices
            facets={[...places.keys()].map((value) => ({ value }))}
            chosen={near ? [nearKey(near)] : []}
            onChoose={(value) =>
              filterLibrary({
                near:
                  near && value === nearKey(near)
                    ? undefined
                    : places.get(value)?.place,
              })
            }
            wordOf={(value) => places.get(value)?.name ?? value}
          />
        ) : null}
      </Rule>
      {facets.cameras.length ? (
        <Rule name={t('Camera')}>
          <Choices
            facets={facets.cameras}
            chosen={filter.cameras ?? []}
            onChoose={(value) =>
              filterLibrary({ cameras: toggled(filter.cameras, value) })
            }
          />
        </Rule>
      ) : null}
      {facets.keywords.length ? (
        <Rule name={t('Keywords')}>
          <Choices
            facets={facets.keywords}
            chosen={filter.keywords ?? []}
            onChoose={(value) =>
              filterLibrary({ keywords: toggled(filter.keywords, value) })
            }
          />
        </Rule>
      ) : null}
      {edits ? (
        <Button
          size="sm"
          disabled={!canKeep}
          onClick={() => void keepSmart(edits)}
          className="pointer-coarse:h-11"
        >
          {t('Keep the change')}
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          disabled={!canKeep}
          onClick={() => askName({ make: 'smart' })}
          className="pointer-coarse:h-11"
        >
          {t('Keep as a collection…')}
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        disabled={!rulesOn(filter)}
        onClick={clearFilter}
        className="pointer-coarse:h-11"
      >
        {t('Show all photos')}
      </Button>
    </div>
  );
}

const toggled = (list: readonly string[] | undefined, value: string) =>
  list?.includes(value)
    ? list.filter((each) => each !== value)
    : [...(list ?? []), value];
