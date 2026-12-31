'use client';

import {
  type BlendSpacing,
  endLiveBlend,
  type LiveBlend,
  layerName,
} from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Switch } from '@photo/ui/components/switch';
import {
  ArrowLeftRightIcon,
  BlendIcon,
  HashIcon,
  LayersIcon,
  MoveHorizontalIcon,
  UnlinkIcon,
} from 'lucide-react';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { SwitchLine } from '../../../shared/ui/switch-line';
import { Says, type WayOf, Ways } from '../../../shared/ui/ways';
import { changeBlend } from '../model/pace';
import { PaceValues } from './pace-values';

const WAYS: readonly WayOf<BlendSpacing['kind']>[] = [
  {
    way: 'smooth',
    name: msg('Smoothly'),
    icon: BlendIcon,
    says: msg('As many as it takes to look like one.'),
  },
  {
    way: 'steps',
    name: msg('By number'),
    icon: HashIcon,
    says: msg('So many between the two.'),
  },
  {
    way: 'distance',
    name: msg('By distance'),
    icon: MoveHorizontalIcon,
    says: msg('One every so far along the way.'),
  },
];

/** The slider ends here; more can be typed. */
const [MOST_STEPS, MOST_TYPED] = [100, 1000];
const MOST_EVERY = 50;

/** How many steps are between the two, the line they follow, and its end. */
export function BlendValues({
  photo,
  blend,
}: {
  photo: Photo;
  blend: LiveBlend;
}) {
  const t = useT();
  const id = useId();
  const { spacing, spine } = blend;
  const change = (
    to: Parameters<typeof changeBlend>[2],
    { live = false } = {},
  ) => changeBlend(photo.id, blend.id, to, live);
  const end = (how: 'release' | 'expand') =>
    usePhotoStore
      .getState()
      .edit(photo.id, (now) => endLiveBlend(now, blend.id, how));
  const start = (kind: BlendSpacing['kind']): BlendSpacing =>
    kind === 'steps'
      ? { kind, count: Math.min(MOST_STEPS, blend.steps.length) }
      : kind === 'distance'
        ? { kind, every: 5 }
        : { kind };
  const lines = photo.steps.filter(
    ({ id: stepId, toolId }) =>
      toolId === 'layer:path' &&
      ![blend.from, blend.to, ...blend.steps].includes(stepId),
  );
  const says = WAYS.find(({ way }) => way === spacing.kind)?.says ?? '';
  return (
    <>
      <div
        role="toolbar"
        aria-label={t('How many between')}
        className="flex flex-wrap gap-1"
      >
        <Ways
          ways={WAYS}
          now={spacing.kind}
          onPick={(kind) =>
            kind !== spacing.kind && change({ spacing: start(kind) })
          }
        />
      </div>
      <Says>{t(says)}</Says>
      {spacing.kind === 'steps' ? (
        <ValueLine
          id={`${id}-count`}
          name={t('Between them')}
          value={spacing.count}
          least={1}
          most={MOST_TYPED}
          toSlider={(count) => (count - 1) / (MOST_STEPS - 1)}
          fromSlider={(at) => 1 + Math.round(at * (MOST_STEPS - 1))}
          onChange={(count) =>
            change({ spacing: { kind: 'steps', count } }, { live: true })
          }
        />
      ) : spacing.kind === 'distance' ? (
        <ValueLine
          id={`${id}-every`}
          name={t('One every')}
          unit="%"
          value={spacing.every}
          least={0.1}
          most={MOST_EVERY}
          toSlider={(every) => Math.sqrt(every / MOST_EVERY)}
          fromSlider={(at) =>
            Math.max(0.1, Math.round(at * at * MOST_EVERY * 10) / 10)
          }
          onChange={(every) =>
            change({ spacing: { kind: 'distance', every } }, { live: true })
          }
        />
      ) : null}
      <PaceValues photo={photo} blend={blend} />
      <SwitchLine
        name={t('Even gaps, whatever their size')}
        checked={!!blend.gaps}
        onChange={(gaps) => change({ gaps })}
      />
      {lines.length || spine ? (
        <div className="grid grid-cols-1 gap-1.5">
          <label htmlFor={`${id}-line`} className="text-(length:--text-ui)">
            {t('The way between them')}
          </label>
          <NativeSelect
            id={`${id}-line`}
            className="w-full"
            value={spine ?? ''}
            onChange={({ target }) => change({ spine: target.value || null })}
          >
            <NativeSelectOption value="">{t('Straight')}</NativeSelectOption>
            {lines.map((line) => (
              <NativeSelectOption key={line.id} value={line.id}>
                {t(layerName(photo, line))}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      {spine ? (
        <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
          <label
            htmlFor={`${id}-turn`}
            className="text-(length:--text-ui) whitespace-nowrap"
          >
            {t('Turned with the line')}
          </label>
          <Switch
            id={`${id}-turn`}
            checked={blend.orient === 'path'}
            onCheckedChange={(on) => change({ orient: on ? 'path' : 'page' })}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {spine ? (
          <BarChip
            data-blend="reverse"
            onClick={() => change({ reverse: true })}
          >
            <ArrowLeftRightIcon className="size-4" />
            {t('Other way round')}
          </BarChip>
        ) : null}
        <BarChip data-blend="release" onClick={() => end('release')}>
          <UnlinkIcon className="size-4" />
          {t('Only the two')}
        </BarChip>
        <BarChip data-blend="expand" onClick={() => end('expand')}>
          <LayersIcon className="size-4" />
          {t('Into layers')}
        </BarChip>
      </div>
    </>
  );
}
