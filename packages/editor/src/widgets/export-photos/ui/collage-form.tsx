'use client';

import {
  COLLAGE_LAYOUTS,
  COLLAGE_SHAPES,
  type CollageSettings,
} from '@photo/doc';
import { LAYOUTS, MAX_CANVAS } from '@photo/engine';

import { msg, useT } from '../../../shared/i18n';
import {
  ChoiceRow,
  NumberRow,
  SliderRow,
} from '../../../shared/ui/setting-rows';
import { Section } from '../../../shared/ui/split-dialog';
import { type Part, PICTURE_FORMATS, QUALITY, Rows } from './page-settings';
import { ColorRow } from './rows';

const COLLAGE_OPTIONS = COLLAGE_LAYOUTS.map((value) => ({
  value: value as string,
  label: LAYOUTS[value]?.label ?? msg('All of them, as they are'),
}));

const SHAPE_OPTIONS = COLLAGE_SHAPES.map((value) => ({
  value,
  label: value === 'photo' ? msg('Like the first photo') : value,
}));

const FITS = [
  { value: 'cover', label: msg('Fill cells') },
  { value: 'contain', label: msg('Show whole photos') },
] as const;

export function CollageForm({ settings, onChange }: Part<CollageSettings>) {
  const t = useT();
  const isAll = settings.layout === 'all';
  const isJoined = !!LAYOUTS[settings.layout]?.join;
  return (
    <>
      <Section title={t('Layout')}>
        <Rows>
          <ChoiceRow
            label={t('How they lie')}
            value={settings.layout}
            options={COLLAGE_OPTIONS}
            isWide
            onChange={(layout) => onChange({ layout })}
          />
          {isJoined ? null : (
            <ChoiceRow
              label={isAll ? t('Its shape, about') : t('Cell shape')}
              value={settings.shape}
              options={SHAPE_OPTIONS}
              onChange={(shape) => onChange({ shape })}
            />
          )}
          {isAll || isJoined ? null : (
            <ChoiceRow
              label={t('Fit')}
              value={settings.fit}
              options={FITS}
              onChange={(fit) => onChange({ fit })}
            />
          )}
          <SliderRow
            label={t('Between')}
            value={settings.gap}
            min={0}
            max={10}
            step={0.1}
            unit="%"
            onChange={(gap) => onChange({ gap })}
          />
          <SliderRow
            label={t('Margins')}
            value={settings.margin}
            min={0}
            max={15}
            step={0.1}
            unit="%"
            onChange={(margin) => onChange({ margin })}
          />
          <SliderRow
            label={t('Corners')}
            value={settings.radius}
            min={0}
            max={50}
            unit="%"
            onChange={(radius) => onChange({ radius })}
          />
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
        </Rows>
      </Section>
      <Section title={t('File')}>
        <Rows>
          <NumberRow
            label={t('Width')}
            value={settings.width}
            min={200}
            max={MAX_CANVAS}
            unit="px"
            onChange={(width) => onChange({ width })}
          />
          <ChoiceRow
            label={t('Format')}
            value={settings.format}
            options={PICTURE_FORMATS}
            onChange={(format) => onChange({ format })}
          />
          {settings.format === 'jpeg' ? (
            <SliderRow
              label={t(QUALITY)}
              value={settings.quality}
              onChange={(quality) => onChange({ quality })}
            />
          ) : null}
        </Rows>
      </Section>
    </>
  );
}
