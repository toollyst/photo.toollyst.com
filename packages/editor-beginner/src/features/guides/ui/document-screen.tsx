'use client';

import { setMeasure, setRulerZero } from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  DEFAULT_PPI,
  fromPixels,
  isUnit,
  UNITS,
  type Unit,
} from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { useId } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { lengthsOf } from '../../../shared/lib/lengths';
import { BarChip } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { SettledNumber } from '../../../shared/ui/settled-number';

const NAMES: Record<Unit, string> = {
  px: msg('Pixels'),
  in: msg('Inches'),
  cm: msg('Centimeters'),
  mm: msg('Millimeters'),
  pt: msg('Points'),
  pc: msg('Picas'),
  '%': msg('Percent'),
};

const PPIS = [72, 150, 300, 600] as const;

/** What the photo is measured in, how fine it prints, and how far it goes past its cut. */
function DocumentScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const { edit } = usePhotoStore.getState();
  const { layout } = photo;
  const unit = layout?.units ?? 'px';
  const ppi = layout?.ppi ?? DEFAULT_PPI;
  const frame = layerFrame(photo);
  const set = (change: Parameters<typeof setMeasure>[1]) =>
    edit(photo.id, (now) => setMeasure(now, change));
  // On paper a length: the document's, or the one read most here.
  const paper = unit === 'px' || unit === '%' ? 'mm' : unit;
  const printed = (px: number) => {
    const said = fromPixels(px, paper, ppi) ?? px;
    return (
      Math.round(said * (paper === 'in' ? 100 : 10)) /
      (paper === 'in' ? 100 : 10)
    );
  };
  const zero = layout?.zero;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-1.5">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Measured in')}
        </label>
        <NativeSelect
          id={id}
          size="sm"
          value={unit}
          onChange={({ target }) =>
            isUnit(target.value) && set({ units: target.value })
          }
          className="w-full pointer-coarse:*:[select]:h-11!"
        >
          {UNITS.map((each) => (
            <NativeSelectOption key={each} value={each}>
              {t(NAMES[each], undefined, 'unit')} ({each})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <section
        aria-label={t('Resolution')}
        className="grid grid-cols-1 gap-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-(length:--text-ui) font-normal whitespace-nowrap">
            {t('Pixels an inch')}
          </h3>
          <SettledNumber
            label={t('Pixels an inch')}
            mark=""
            value={Math.round(ppi * 100) / 100}
            min={1}
            max={10000}
            onChange={(next) => set({ ppi: next })}
            className="w-20"
          />
        </div>
        <div className="flex flex-wrap gap-0.5">
          {PPIS.map((each) => (
            <BarChip
              key={each}
              data-ppi={each}
              pressed={ppi === each}
              onClick={() => set({ ppi: each })}
              className="px-2.5"
            >
              {each}
            </BarChip>
          ))}
        </div>
        <p
          data-printed
          aria-live="polite"
          className="m-0 text-xs font-medium whitespace-nowrap tabular-nums"
        >
          {t('Prints at {width} × {height} {unit}', {
            width: printed(frame.width),
            height: printed(frame.height),
            unit: paper,
          })}
        </p>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'The {width} × {height} pixels stay as they are: only the size on paper changes. For more of them, Image size.',
            { width: frame.width, height: frame.height },
          )}
        </p>
      </section>
      <div className="flex items-center justify-between gap-2">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {t('Bleed past the cut')}
        </span>
        <LengthNumber
          photo={photo}
          frame={frame}
          axis="x"
          label={t('Bleed past the cut')}
          mark=""
          value={layout?.bleed ?? 0}
          min={0}
          max={Math.min(frame.width, frame.height) / 2}
          onChange={(bleed) => set({ bleed })}
          className="w-24"
        />
      </div>
      {zero ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-(length:--text-ui) whitespace-nowrap tabular-nums">
            {t('Counted from {x}, {y}', {
              x: lengthsOf(photo, frame, 'x').show(zero.x),
              y: lengthsOf(photo, frame, 'y').show(zero.y),
            })}
          </span>
          <BarChip
            onClick={() => edit(photo.id, (now) => setRulerZero(now, null))}
          >
            {t('From the corner')}
          </BarChip>
        </div>
      ) : null}
    </div>
  );
}

export const documentScreen: FeatureScreen = {
  id: 'document-settings',
  Screen: DocumentScreen,
};
