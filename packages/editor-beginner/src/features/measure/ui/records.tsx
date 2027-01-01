'use client';

import {
  type MeasureKey,
  type MeasureRecord,
  measureUnitOf,
  recordKeys,
  removeRecords,
  renameRecord,
  setMeasureScale,
} from '@photo/doc';
import {
  downloadRecords,
  layerFrame,
  msg,
  type Photo,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { HelpTip, IconButton, inputClass } from '@photo/ui-fields';
import { DownloadIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { pressFeatureNamed } from '../../../shared/lib/feature-press';
import { BarChip } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { recordArea, saidOf, useLineOn, useMeasure } from '../model/measure';

const SAYS: Record<MeasureKey | 'name' | 'unit', string> = {
  name: msg('Name'),
  unit: msg('Unit'),
  count: msg('Count'),
  length: msg('Length'),
  dx: msg('Across'),
  dy: msg('Down'),
  angle: msg('Angle'),
  area: msg('Area'),
  perimeter: msg('Perimeter'),
  circularity: msg('Roundness'),
  x: msg('From the left'),
  y: msg('From the top'),
  width: msg('Width'),
  height: msg('Height'),
  gray: msg('Mean gray'),
  grayMin: msg('Darkest gray'),
  grayMax: msg('Lightest gray'),
  grayMedian: msg('Median gray'),
  density: msg('Density'),
};

const CELL = 'px-2 py-1 text-left whitespace-nowrap';

/** What was measured, a line each, as long as the photo is kept. */
export function Records({ photo }: { photo: Photo }) {
  const t = useT();
  const { edit } = usePhotoStore.getState();
  const records = photo.layout?.records ?? [];
  const keys = recordKeys(records);
  if (!records.length) return null;
  return (
    <section
      aria-label={t('Record')}
      data-records={records.length}
      className="grid grid-cols-1 gap-1.5"
    >
      <div className="flex items-center gap-1">
        <h3 className="m-0 flex-1 text-xs font-medium whitespace-nowrap">
          {t('Record')}
        </h3>
        <IconButton
          label={t('Save as a table (CSV)')}
          onClick={() =>
            void downloadRecords(photo.id, (key) =>
              translate(SAYS[key], undefined, 'measured'),
            )
          }
          icon={<DownloadIcon className="size-4" />}
          className="size-8 pointer-coarse:size-11"
        />
        <IconButton
          label={t('Clear the record')}
          onClick={() => edit(photo.id, (now) => removeRecords(now, null))}
          icon={<Trash2Icon className="size-4" />}
          className="size-8 pointer-coarse:size-11"
        />
      </div>
      {/* As wide as what was measured: it slides by itself. */}
      <div className="max-h-72 overflow-auto rounded-md border scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        <table className="w-max min-w-full border-collapse font-mono text-2xs tabular-nums">
          <thead className="sticky top-0 bg-sidebar text-muted-foreground">
            <tr className="border-b">
              <th className={CELL}>{t(SAYS.name, undefined, 'measured')}</th>
              {keys.map((key) => (
                <th key={key} className={CELL}>
                  {t(SAYS[key], undefined, 'measured')}
                </th>
              ))}
              <th className={CELL}>
                <span className="sr-only">{t('Remove')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <Line key={record.id} photo={photo} record={record} keys={keys} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Line({
  photo,
  record: { id, name, unit, values },
  keys,
}: {
  photo: Photo;
  record: MeasureRecord;
  keys: readonly MeasureKey[];
}) {
  const t = useT();
  const { edit } = usePhotoStore.getState();
  return (
    <tr className="border-b last:border-b-0">
      <td className="p-0.5">
        <NameField
          label={t('Name')}
          value={said(name, t)}
          onChange={(next) =>
            edit(photo.id, (now) => renameRecord(now, id, next))
          }
          className="h-7 w-28 text-2xs"
        />
      </td>
      {keys.map((key) => {
        const value = values[key];
        const of = measureUnitOf(key, unit);
        return (
          <td key={key} className={CELL}>
            {value === undefined ? '' : `${value}${of ? ` ${of}` : ''}`}
            {key === 'angle' && value !== undefined ? '°' : ''}
          </td>
        );
      })}
      <td className="p-0.5">
        <IconButton
          label={t('Remove {name}', { name: said(name, t) })}
          onClick={() => edit(photo.id, (now) => removeRecords(now, [id]))}
          icon={<Trash2Icon className="size-3.5" />}
          className="size-7 pointer-coarse:size-11"
        />
      </td>
    </tr>
  );
}

/** A name it was given for its kind ("Line 2") in the person's words; one they typed as it is. */
function said(name: string, t: ReturnType<typeof useT>) {
  const [, kind, number] =
    /^(Line|Selection|Part|Count) (\d+)$/.exec(name) ?? [];
  return kind ? `${t(kind, undefined, 'measured')} ${number}` : name;
}

/** How long something in the photo is for real, from the line drawn on it: what is measured from then on is said so. */
export function RealLength({ photo }: { photo: Photo }) {
  const t = useT();
  const line = useLineOn(photo.id);
  const scale = photo.layout?.scale;
  const [unit, setUnit] = useState(scale?.unit ?? 'cm');
  const { edit } = usePhotoStore.getState();
  if (!line && !scale) return null;
  const frame = layerFrame(photo);
  const pixels = line
    ? Math.hypot(
        (line.b.x - line.a.x) * frame.width,
        (line.b.y - line.a.y) * frame.height,
      )
    : (scale?.pixels ?? 0);
  const length = scale ? (scale.length * pixels) / scale.pixels : null;
  const set = (next: number, of: string) =>
    edit(photo.id, (now) =>
      setMeasureScale(now, { pixels, length: next, unit: of }),
    );
  return (
    <section
      aria-label={t('Real length')}
      className="flex items-center gap-1.5 text-(length:--text-ui)"
    >
      <span className="flex min-w-0 flex-1 items-center gap-1 whitespace-nowrap">
        {line
          ? t('Real length')
          : t('{pixels} px are', { pixels: Math.round(pixels) })}
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {t(
              'Draw along something whose length you know and type it: everything measured after is said in that unit.',
            )}
          </p>
        </HelpTip>
      </span>
      <SettledNumber
        label={t('Real length')}
        mark=""
        open
        value={length === null ? null : Number(length.toPrecision(5))}
        min={1e-9}
        max={1e12}
        onChange={(next) => set(next, unit)}
        className="w-18 shrink-0"
      />
      <span className="w-12 shrink-0">
        <input
          aria-label={t('Unit')}
          value={unit}
          maxLength={12}
          onChange={({ target }) => setUnit(target.value)}
          onBlur={() => {
            if (!unit.trim()) setUnit(scale?.unit ?? 'cm');
            else if (scale && unit.trim() !== scale.unit) {
              set(length ?? scale.length, unit);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          className={`${inputClass} h-7 px-1.5 text-2xs pointer-coarse:h-11`}
        />
      </span>
      {scale ? (
        <IconButton
          label={t('Back to the photo’s own unit')}
          onClick={() => edit(photo.id, (now) => setMeasureScale(now, null))}
          icon={<Trash2Icon className="size-3.5" />}
          className="size-7 pointer-coarse:size-11"
        />
      ) : null}
    </section>
  );
}

/** What is selected, measured: all of it, or each place it is in, however small. */
export function MeasureArea({ photo }: { photo: Photo }) {
  const t = useT();
  const least = useMeasure((s) => s.least);
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex flex-wrap gap-1.5">
        <BarChip
          data-record="area"
          disabled={!photo.area}
          onClick={() => void recordArea(photo.id, false)}
        >
          {t('Record what is selected')}
        </BarChip>
        <BarChip
          data-record="parts"
          disabled={!photo.area}
          onClick={() => void recordArea(photo.id, true)}
        >
          {t('Each place of its own')}
        </BarChip>
      </div>
      <Least least={least} />
    </div>
  );
}

/** Specks smaller than this are no place of their own. */
export function Least({ least }: { least: number }) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-2 text-(length:--text-ui)">
      <span className="whitespace-nowrap">{t('Leave out under')}</span>
      <SettledNumber
        label={t('Leave out under, in pixels of area')}
        mark="px²"
        value={least}
        min={1}
        max={1e9}
        onChange={(next) => useMeasure.setState({ least: Math.round(next) })}
        className="w-24 [&>input]:pl-7"
      />
    </div>
  );
}

/** The line there is, in numbers. */
export function LineSaid({ photo }: { photo: Photo }) {
  const t = useT();
  const line = useLineOn(photo.id);
  if (!line) return null;
  const { length, dx, dy, angle, unit } = saidOf(photo, line);
  const rows: [string, string][] = [
    [t('Length', undefined, 'measured'), `${length} ${unit}`],
    [t('Across', undefined, 'measured'), `${dx} ${unit}`],
    [t('Down', undefined, 'measured'), `${dy} ${unit}`],
    [t('Angle', undefined, 'measured'), `${angle}°`],
  ];
  return (
    <dl
      data-line-said
      aria-live="polite"
      className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs"
    >
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="whitespace-nowrap text-muted-foreground">{name}</dt>
          <dd className="m-0 text-right font-mono whitespace-nowrap tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RecordScreen({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-4">
      <MeasureArea photo={photo} />
      <RealLength photo={photo} />
      <BarChip
        data-scale-bar
        onClick={() => void pressFeatureNamed(photo.id, 'scale-bar')}
        className="justify-self-start"
      >
        {t('Put a scale bar on the photo')}
      </BarChip>
      {photo.layout?.records?.length ? (
        <Records photo={photo} />
      ) : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'What is measured stays here with the photo, and saves as a table.',
          )}
        </p>
      )}
    </div>
  );
}

export const recordScreen: FeatureScreen = {
  id: 'record-measurements',
  Screen: RecordScreen,
};
