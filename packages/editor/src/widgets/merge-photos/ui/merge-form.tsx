'use client';

import type { MergeKind, MergeSettings } from '@photo/doc';

import { msg, useT } from '../../../shared/i18n';
import {
  ChoiceRow,
  SliderRow,
  SwitchRow,
} from '../../../shared/ui/setting-rows';
import { Section } from '../../../shared/ui/split-dialog';

const GHOSTS = [
  { value: 'off', label: msg('Off') },
  { value: 'low', label: msg('Low') },
  { value: 'medium', label: msg('Standard') },
  { value: 'high', label: msg('High') },
] as const;

const WAYS = [
  {
    value: 'median',
    label: msg('Median'),
    what: msg('What stands still stays; passers-by and noise go.'),
  },
  {
    value: 'mean',
    label: msg('Mean'),
    what: msg('All of them at once: less noise, and water as a long exposure.'),
  },
  {
    value: 'lighten',
    label: msg('Lighten'),
    what: msg('The lightest of each place: star trails, fireworks.'),
  },
  {
    value: 'darken',
    label: msg('Darken'),
    what: msg('The darkest of each place: glints and reflections go.'),
  },
] as const;

const LAYOUTS = [
  { value: 'auto', label: msg('Auto') },
  { value: 'perspective', label: msg('Perspective') },
  { value: 'cylindrical', label: msg('Cylindrical') },
  { value: 'spherical', label: msg('Spherical') },
] as const;

const EDGES = [
  { value: 'crop', label: msg('Crop off') },
  { value: 'stretch', label: msg('Stretch out') },
  { value: 'fill', label: msg('Fill in') },
  { value: 'clear', label: msg('Leave clear') },
] as const;

const Note = ({ children }: { children: string }) => (
  <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
    {children}
  </p>
);

/** What can be set of a merge, as its kind has it. */
export function MergeForm({
  kind,
  settings,
  onChange,
  reference,
  showGhosts,
  onShowGhosts,
}: {
  kind: MergeKind;
  settings: MergeSettings;
  onChange: (change: Partial<MergeSettings>) => void;
  /** The shot the others are lined up on. */
  reference: {
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (id: string) => void;
  };
  showGhosts: boolean;
  onShowGhosts: (on: boolean) => void;
}) {
  const t = useT();
  const moved = (
    <Section title={t('What moved')}>
      <ChoiceRow
        label={t('Remove ghosts')}
        value={settings.ghosts}
        options={GHOSTS}
        onChange={(ghosts) => onChange({ ghosts })}
      />
      {settings.ghosts === 'off' ? null : (
        <SwitchRow
          label={t('Show what is removed')}
          checked={showGhosts}
          onChange={onShowGhosts}
        />
      )}
    </Section>
  );
  if (kind === 'panorama' || kind === 'hdr-panorama') {
    return (
      <>
        <Section title={t('Panorama')}>
          <ChoiceRow
            label={t('Laid flat')}
            value={settings.layout}
            options={LAYOUTS}
            onChange={(layout) => onChange({ layout })}
          />
          <ChoiceRow
            label={t('Ragged edges')}
            value={settings.edges}
            options={EDGES}
            onChange={(edges) => onChange({ edges })}
          />
          {settings.edges === 'stretch' ? (
            <SliderRow
              label={t('How far')}
              value={settings.stretch}
              unit="%"
              onChange={(stretch) => onChange({ stretch })}
            />
          ) : null}
          <SliderRow
            label={t('Straighten')}
            value={settings.turn}
            min={-45}
            max={45}
            step={0.1}
            unit="°"
            onChange={(turn) => onChange({ turn })}
          />
        </Section>
        {kind === 'hdr-panorama' ? moved : null}
      </>
    );
  }
  const way = WAYS.find(({ value }) => value === settings.way);
  return (
    <>
      {kind === 'stack' ? (
        <Section title={t('What each place shows')}>
          <ChoiceRow
            label={t('Of all of them')}
            value={settings.way}
            options={WAYS}
            onChange={(next) => onChange({ way: next })}
          />
          {way ? <Note>{t(way.what)}</Note> : null}
        </Section>
      ) : null}
      {kind === 'hdr' ? moved : null}
      <Section title={t('Lined up')}>
        <SwitchRow
          label={t('Line them up first')}
          checked={settings.align}
          onChange={(align) => onChange({ align })}
        />
        <ChoiceRow
          label={t('On this photo')}
          value={reference.value}
          options={reference.options}
          onChange={reference.onChange}
        />
      </Section>
    </>
  );
}
