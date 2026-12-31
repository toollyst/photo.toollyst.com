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
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { type AppearanceEntry, sameData } from '@photo/engine';
import { PlusIcon } from 'lucide-react';
import { memo, useState } from 'react';

import { selectedLayer } from '../../../shared/model/layer-values';
import { gradientCss } from '../../../shared/ui/color/gradient-bar';
import { BarChip } from '../../../shared/ui/glass';
import { OrderList } from '../../../shared/ui/order-list';
import { ownPaints, Round } from '../../../shared/ui/round';
import { RowHead } from '../../../shared/ui/row-head';
import { said, type Unit } from '../model/unit';
import { EntryValues } from './entry-values';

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
  const own = ownPaints(values);
  const change = (what: Parameters<typeof changeAppearance>[2]) =>
    changeAppearance(photo.id, step.id, what);
  const add = (
    entry: Partial<AppearanceEntry> & Pick<AppearanceEntry, 'type'>,
  ) => setOpen(change({ action: 'add', entry }));
  /** Something that shows over what is there already. */
  const wide = Math.max(1, Number(values.strokeWidth) || 0);

  const entryRow = (index: number) => {
    const entry = entries[index];
    return {
      name: t(nameOf(entry)),
      row: (
        <EntryRow
          photo={photo}
          stepId={step.id}
          index={index}
          entry={entry}
          unit={unit}
          open={open === index}
          onOpen={setOpen}
        />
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
          data-add-look="fill"
          aria-label={t('Add fill')}
          onClick={() => add({ type: 'fill', color: '#ffffff', opacity: 50 })}
        >
          <PlusIcon className="size-4" />
          {t('Fill')}
        </BarChip>
        <BarChip
          data-add-look="stroke"
          aria-label={t('Add outline')}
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

const nameOf = ({ type }: AppearanceEntry) =>
  type === 'stroke' ? msg('Outline') : msg('Fill');

type EntryRowProps = {
  photo: Photo;
  stepId: string;
  index: number;
  entry: AppearanceEntry;
  unit: Unit;
  open: boolean;
  /** Opens the entry at a place, or none. */
  onOpen: (index: number | null) => void;
};

/** One entry of the list. One that is as it was isn't drawn again for another. */
const EntryRow = memo(
  function EntryRow({
    photo,
    stepId,
    index,
    entry,
    unit,
    open,
    onOpen,
  }: EntryRowProps) {
    const t = useT();
    const line = entry.type === 'stroke';
    const change = (what: Parameters<typeof changeAppearance>[2]) =>
      changeAppearance(photo.id, stepId, what);
    const set = (next: Partial<AppearanceEntry>) =>
      change({ action: 'change', index, entry: next });
    return (
      <div data-entry={entry.type}>
        <RowHead
          mark={
            entry.paint === 'color' ? (
              <ColorButton
                label={t('Color')}
                value={entry.color}
                alpha
                place={{ stepId, at: `appearance.${index}` }}
                onChange={(color) => set({ color, swatch: '' })}
                className="size-7"
              />
            ) : (
              <span className="flex size-7 items-center justify-center pointer-coarse:size-11">
                <Round
                  paint={gradientCss([
                    { at: 0, color: entry.color },
                    ...entry.stops,
                    { at: 100, color: entry.end },
                  ])}
                  className="size-7"
                />
              </span>
            )
          }
          name={t(nameOf(entry))}
          note={line ? `${said(entry.width, unit)} ${unit.name}` : undefined}
          open={open}
          hidden={entry.hidden}
          onOpen={() => onOpen(open ? null : index)}
          onHide={() => set({ hidden: !entry.hidden })}
        />
        {open ? (
          <EntryValues
            photo={photo}
            stepId={stepId}
            index={index}
            entry={entry}
            unit={unit}
            set={set}
            onDuplicate={() => onOpen(change({ action: 'duplicate', index }))}
            onRemove={() => {
              onOpen(null);
              change({ action: 'remove', index });
            }}
          />
        ) : null}
      </div>
    );
  },
  // The photo is only asked for this entry's own colors.
  (a, b) =>
    a.photo.id === b.photo.id &&
    a.stepId === b.stepId &&
    a.index === b.index &&
    a.open === b.open &&
    sameData(a.unit, b.unit) &&
    sameData(a.entry, b.entry),
);
