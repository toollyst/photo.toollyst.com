'use client';

import type { Step } from '@photo/doc';
import {
  ColorButton,
  ColorSwatchButton,
  cn,
  importSwatches,
  type Photo,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  normalizeTable,
  readSwatchFile,
  type TableColor,
  writtenColors,
} from '@photo/engine';
import { Input } from '@photo/ui/components/input';
import { toast } from '@photo/ui/components/toast';
import {
  FolderOpenIcon,
  LockIcon,
  PaletteIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';

import { lookMove } from '../../../shared/lib/look-rows';
import type { OwnPart } from '../../../shared/lib/own-parts';
import {
  type LayerValues,
  selectedLayer,
} from '../../../shared/model/layer-values';
import { ThresholdEditor } from '../../../shared/ui/color/threshold-editor';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import {
  drawnOf,
  MOST,
  ownOf,
  turned,
  withOneMore,
  without,
} from '../model/table';
import { useTable } from '../model/use-table';

const NONE: readonly never[] = [];
/** A clear color shows what a clear picture does. */
const CLEAR = 'transparent';

/** The colors side by side, one Tab to them all and the arrows between. */
function Colors({
  kept,
  shown,
  locks,
  picked,
  onPick,
}: {
  kept: readonly TableColor[];
  shown: readonly string[];
  /** Those held are marked: not where all of them are one's own. */
  locks: boolean;
  picked: string | null;
  onPick: (color: string | null) => void;
}) {
  const t = useT();
  const grid = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const stop = at && shown.includes(at) ? at : shown[0];
  const held = new Set(kept.map(({ color }) => color));
  const go = (event: KeyboardEvent) => {
    if (!grid.current || !stop) return;
    const across = getComputedStyle(grid.current).gridTemplateColumns.split(
      ' ',
    ).length;
    const rows: string[][] = [];
    for (let i = 0; i < shown.length; i += across) {
      rows.push(shown.slice(i, i + across));
    }
    const to = lookMove(rows, stop, {
      key: event.key,
      all: event.metaKey || event.ctrlKey,
      page: 4,
    });
    if (!to) return;
    event.preventDefault();
    event.stopPropagation();
    setAt(to);
    grid.current.querySelector<HTMLElement>(`[data-of="${to}"]`)?.focus();
  };
  return (
    <div
      ref={grid}
      role="toolbar"
      aria-label={t('Color table')}
      onKeyDown={go}
      // The first and last rows' rings are inside what scrolls.
      className="-m-1 grid max-h-54 min-w-0 scrollbar-thin grid-cols-8 gap-1 overflow-y-auto scrollbar-thumb-border scrollbar-track-transparent p-1 pointer-coarse:max-h-72 pointer-coarse:grid-cols-6"
    >
      {shown.map((color) => {
        const as = drawnOf(kept, color);
        const clear = as === CLEAR;
        const name =
          as === color
            ? color
            : t('{color}, drawn as {other}', {
                color,
                other: clear ? t('None') : as,
              });
        return (
          <span key={color} className="relative grid">
            <ColorSwatchButton
              data-of={color}
              data-as={as}
              color={clear ? '' : as}
              label={name}
              selected={color === picked}
              tabIndex={color === stop ? 0 : -1}
              onFocus={() => setAt(color)}
              onClick={() => onPick(color === picked ? null : color)}
              className={cn(
                'aspect-square size-auto w-full pointer-coarse:size-auto',
                clear && 'bg-checkerboard',
              )}
            />
            {locks && held.has(color) ? (
              <LockIcon
                aria-hidden="true"
                className="pointer-events-none absolute right-0.5 bottom-0.5 size-3 rounded-sm bg-background/80 p-px"
              />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

/** A table chosen from the picture, or one's own, and each color of it changed by hand. */
function Table({ of, photo }: { of: LayerValues; photo: Photo }) {
  const t = useT();
  const kept = of.values.table as readonly TableColor[];
  const own = of.values.from === 'own' && kept.length > 0;
  const asked = useTable(
    of.photoId,
    of.into,
    own
      ? null
      : {
          from: 'picture',
          count: Number(of.values.count),
          table: kept,
          mixed: of.values.mixing !== 'none' && Number(of.values.amount) > 0,
        },
  );
  const shown = own ? kept.map(({ color }) => color) : (asked ?? NONE);
  const [wanted, setPicked] = useState<string | null>(null);
  const picked = wanted && shown.includes(wanted) ? wanted : null;
  const files = useRef<HTMLInputElement>(null);
  const swatches =
    usePhotoStore((s) => s.photos[photo.id]?.library?.swatches) ?? NONE;
  const put = (table: readonly TableColor[]) => of.set({ table });
  const use = (colors: readonly { color: string }[]) => {
    const all = normalizeTable(
      colors.map(({ color }) => color),
      Number.POSITIVE_INFINITY,
    );
    if (!all.length) {
      toast.add({
        type: 'error',
        title: translate('No colors were found in it.'),
      });
      return;
    }
    if (all.length > MOST) {
      toast.add({
        type: 'info',
        title: translate('The first {count} of {all} colors are used', {
          count: MOST,
          all: all.length,
        }),
      });
    }
    of.set({ from: 'own', table: all.slice(0, MOST) });
  };
  const keep = () => {
    const made = importSwatches(
      photo.id,
      shown.flatMap((color) => {
        const as = drawnOf(kept, color);
        return as === CLEAR
          ? []
          : [{ name: as, color: as, group: translate('Few colors') }];
      }),
    );
    toast.add(
      made
        ? {
            type: 'success',
            title:
              made.length === 1
                ? translate('1 swatch added')
                : translate('{count} swatches added', { count: made.length }),
          }
        : {
            type: 'info',
            title: translate('The photo has these swatches already'),
          },
    );
  };
  const as = picked ? drawnOf(kept, picked) : null;
  const isHeld = picked && kept.some(({ color }) => color === picked);
  return (
    <div data-few-colors={shown.length} className="grid grid-cols-1 gap-3">
      <div role="toolbar" aria-label={t('Chosen from')} className="flex">
        <BarChip
          pressed={!own}
          onClick={() =>
            own &&
            of.set({
              from: 'picture',
              // Only what was made into another still says something of the picture's.
              table: kept.filter((each) => each.as),
            })
          }
        >
          {t('The picture')}
        </BarChip>
        <BarChip
          pressed={own}
          disabled={!own && !shown.length}
          onClick={() =>
            own || of.set({ from: 'own', table: ownOf(kept, shown) })
          }
        >
          {t('My colors')}
        </BarChip>
      </div>
      <Colors
        kept={kept}
        shown={shown}
        locks={!own}
        picked={picked}
        onPick={setPicked}
      />
      {picked && as ? (
        <section
          key={own ? 'own' : picked}
          aria-label={picked}
          data-color-of-table={picked}
          className="flex flex-wrap items-center gap-1 rounded-lg bg-foreground/5 p-2"
        >
          <ColorButton
            label={own ? t('Color') : t('{color} becomes', { color: picked })}
            value={as}
            alpha
            onChange={(next) => {
              if (!own || next === CLEAR || as !== picked) {
                put(turned(kept, picked, next));
              } else if (!shown.includes(next)) {
                // One's own color itself is moved: what is near it goes to it.
                put(
                  kept.map((each) =>
                    each.color === picked ? { color: next } : each,
                  ),
                );
                setPicked(next);
              }
            }}
          />
          {as === picked ? null : (
            <BarTile
              label={t('Back to {color}', { color: picked })}
              icon={<RotateCcwIcon className="size-3.5" />}
              onClick={() => put(turned(kept, picked, picked))}
              className="pointer-coarse:size-11"
            />
          )}
          {own ? (
            <BarChip
              onClick={() => {
                setPicked(null);
                put(without(kept, picked));
              }}
            >
              <Trash2Icon className="size-4" />
              {t('Remove')}
            </BarChip>
          ) : (
            <BarChip
              pressed={!!isHeld}
              title={t('It stays in the table whatever the picture becomes')}
              onClick={() =>
                put(
                  isHeld ? without(kept, picked) : turned(kept, picked, picked),
                )
              }
            >
              <LockIcon className="size-4" />
              {t('Hold this color')}
            </BarChip>
          )}
        </section>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {own ? (
          <BarChip
            disabled={kept.length >= MOST}
            onClick={() => {
              const { table, color } = withOneMore(kept, '#808080');
              put(table);
              setPicked(color);
            }}
          >
            <PlusIcon className="size-4" />
            {t('Add color')}
          </BarChip>
        ) : null}
        {swatches.length ? (
          <BarChip onClick={() => use(swatches)}>
            <PaletteIcon className="size-4" />
            {t('From swatches')}
          </BarChip>
        ) : null}
        <BarChip onClick={() => files.current?.click()}>
          <FolderOpenIcon className="size-4" />
          {t('From a file')}
        </BarChip>
        <BarChip disabled={!shown.length} onClick={keep}>
          <PlusIcon className="size-4" />
          {t('Keep as swatches')}
        </BarChip>
        <input
          ref={files}
          type="file"
          accept=".ase,.aco,.css,.scss,.less,.html,.htm,.svg"
          hidden
          onChange={async (event) => {
            const [file] = event.target.files ?? [];
            event.target.value = '';
            if (file) {
              use(
                readSwatchFile(new Uint8Array(await file.arrayBuffer())) ??
                  NONE,
              );
            }
          }}
        />
      </div>
      <Input
        aria-label={t('Paste a list of colors')}
        placeholder={t('Paste colors: #1e90ff, tomato')}
        className="pointer-coarse:h-11"
        onPaste={(event) => {
          // Taken whole: a line of text loses where its lines ended.
          const found = writtenColors(event.clipboardData.getData('text'));
          if (found.length < 2) return;
          event.preventDefault();
          use(found);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          const field = event.currentTarget;
          if (!field.value.trim()) return;
          use(writtenColors(field.value));
          field.value = '';
        }}
      />
    </div>
  );
}

/** Few colors: the table of them to change by hand, or where ink parts from paper. */
export const fewColorsPart: OwnPart = {
  id: 'few-colors',
  when: (step) => step.toolId === 'layer:few-colors',
  Part: ({ photo, step }: { photo: Photo; step: Step }) => {
    const of = selectedLayer(photo, step);
    return of.values.look === 'two' ? (
      <ThresholdEditor of={of} />
    ) : (
      <Table of={of} photo={photo} />
    );
  },
  omit: ['from', 'table', 'level'],
};
