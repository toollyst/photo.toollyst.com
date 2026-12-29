'use client';

import {
  appearanceOf,
  appearanceRows,
  moveAppearanceRow,
  type Step,
} from '@photo/doc';
import {
  ColorButton,
  changeAppearance,
  cn,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { AppearanceEntry } from '@photo/engine';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';

import { selectedLayer } from '../../../shared/model/layer-values';
import { BarChip } from '../../../shared/ui/glass';
import { gradientCss } from '../../../shared/ui/gradient-bar';
import { OrderList } from '../../../shared/ui/order-list';
import { said, type Unit } from '../model/unit';
import { EntryValues } from './entry-values';
import { RowHead } from './row-head';

/** A round picture of a paint, the photo's own data. */
const Round = ({
  paint,
  ring,
  className = 'size-5',
}: {
  paint: string;
  ring?: boolean;
  className?: string;
}) => (
  <span
    aria-hidden="true"
    className={cn('shrink-0 rounded-full bg-checkerboard', className)}
  >
    <span
      className="block size-full rounded-full ring-1 ring-foreground/15 ring-inset"
      style={
        ring
          ? {
              background: paint,
              mask: 'radial-gradient(circle, transparent 5px, black 5.5px)',
            }
          : { background: paint }
      }
    />
  </span>
);

/** A layer's own fill and outline, as they are in the values over the list. */
function ownPaints(step: Step, values: Readonly<Record<string, unknown>>) {
  const text = step.toolId === 'layer:text';
  const fill = String(text ? values.color : values.fill);
  const style = text ? 'solid' : String(values.fillStyle);
  const line = Number(values.strokeWidth) > 0 || values.shape === 'line';
  return {
    fill:
      values.shape === 'line'
        ? null
        : style === 'gradient' || style === 'radial'
          ? gradientCss([
              { at: 0, color: fill },
              { at: 100, color: String(values.fillEnd) },
            ])
          : fill,
    line: line ? String(values.stroke ?? values.strokeColor ?? '#000') : null,
  };
}

/**
 * What a layer is painted with besides its own fill and outline, drawn in
 * the order they are listed, the top one last. Its own two are one row
 * among them.
 */
export function AppearanceList({
  photo,
  step,
  unit,
}: {
  photo: Photo;
  step: Step;
  unit: Unit;
}) {
  const t = useT();
  /** The entry opened, by its place in the list. */
  const [open, setOpen] = useState<number | null>(null);
  const entries = appearanceOf(photo, step.id) ?? [];
  const rows = appearanceRows(entries);
  const { values } = selectedLayer(photo, step);
  const own = ownPaints(step, values);
  const change = (what: Parameters<typeof changeAppearance>[2]) =>
    changeAppearance(photo.id, step.id, what);
  const add = (
    entry: Partial<AppearanceEntry> & Pick<AppearanceEntry, 'type'>,
  ) => setOpen(change({ action: 'add', entry }));
  /** Something that shows over what is there already. */
  const wide = Math.max(1, Number(values.strokeWidth) || 0);

  const entryRow = (index: number) => {
    const entry = entries[index];
    const line = entry.type === 'stroke';
    const name = line ? t('Outline') : t('Fill');
    const set = (next: Partial<AppearanceEntry>) =>
      change({ action: 'change', index, entry: next });
    const paint =
      entry.paint === 'color'
        ? null
        : gradientCss([
            { at: 0, color: entry.color },
            ...entry.stops,
            { at: 100, color: entry.end },
          ]);
    return {
      name,
      row: (
        <div data-entry={entry.type}>
          <RowHead
            mark={
              paint ? (
                <span className="flex size-7 items-center justify-center pointer-coarse:size-11">
                  <Round paint={paint} className="size-7" />
                </span>
              ) : (
                <ColorButton
                  label={t('Color')}
                  value={entry.color}
                  alpha
                  place={{ stepId: step.id, at: `appearance.${index}` }}
                  onChange={(color) => set({ color, swatch: '' })}
                  className="size-7"
                />
              )
            }
            name={name}
            note={line ? `${said(entry.width, unit)} ${unit.name}` : undefined}
            open={open === index}
            hidden={entry.hidden}
            onOpen={() => setOpen(open === index ? null : index)}
            onHide={() => set({ hidden: !entry.hidden })}
          />
          {open === index ? (
            <EntryValues
              photo={photo}
              stepId={step.id}
              index={index}
              entry={entry}
              unit={unit}
              set={set}
              onDuplicate={() =>
                setOpen(change({ action: 'duplicate', index }))
              }
              onRemove={() => {
                setOpen(null);
                change({ action: 'remove', index });
              }}
            />
          ) : null}
        </div>
      ),
    };
  };
  const ownRow = {
    name: t('Its own fill and outline'),
    row: (
      <div
        data-entry="own"
        className="flex h-9 items-center gap-1.5 text-(length:--text-ui) whitespace-nowrap text-muted-foreground pointer-coarse:h-11"
      >
        <span className="flex w-7 items-center -space-x-3 pointer-coarse:ml-2">
          {own.fill ? <Round paint={own.fill} /> : null}
          {own.line ? <Round paint={own.line} ring /> : null}
        </span>
        {t('Its own fill and outline')}
      </div>
    ),
  };

  return (
    <section
      aria-label={t('More fills and outlines')}
      data-appearance={entries.length}
      className="grid grid-cols-1 gap-1.5"
    >
      <h3 className="m-0 text-xs font-medium whitespace-nowrap">
        {t('More fills and outlines')}
      </h3>
      {entries.length ? (
        <OrderList
          label={t('More fills and outlines')}
          rows={rows.map((row) => (row === 'own' ? ownRow : entryRow(row)))}
          onMove={(from, to) => {
            const was = rows[from];
            const at = usePhotoStore
              .getState()
              .edit(photo.id, (now) =>
                moveAppearanceRow(now, step.id, from, to),
              );
            setOpen(open !== null && open === was ? (at ?? null) : null);
          }}
        />
      ) : null}
      <div className="flex flex-wrap gap-1">
        <BarChip
          data-add="fill"
          onClick={() => add({ type: 'fill', color: '#ffffff', opacity: 50 })}
        >
          <PlusIcon className="size-4" />
          {t('Fill')}
        </BarChip>
        <BarChip
          data-add="stroke"
          // Round the one it has, so both are seen.
          onClick={() =>
            add({
              type: 'stroke',
              color: '#ffffff',
              width: Math.round((own.line ? wide * 2 : wide) * 100) / 100,
              behind: true,
            })
          }
        >
          <PlusIcon className="size-4" />
          {t('Outline')}
        </BarChip>
      </div>
    </section>
  );
}
