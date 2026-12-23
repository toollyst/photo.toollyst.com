'use client';

import type { ImageSizePlan, ImageSizing } from '@photo/doc';
import { formatBytes, modelStates, useT } from '@photo/editor';
import { getLayerSpec, modelBytes } from '@photo/engine';
import { Label } from '@photo/ui/components/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { HelpTip } from '@photo/ui-fields';
import { useEffect, useId, useState } from 'react';

import { NumberField } from './number-field';
import { Section } from './section';

/** The ways the engine's resize makes pixels. */
const smoothing = getLayerSpec('resize')?.props.smoothing;
const METHODS = smoothing?.type === 'select' ? smoothing.options : [];

/** What the model still has to download here, in bytes: 0 once it is on the device. */
function useModelToGet(): number {
  const [bytes, setBytes] = useState(0);
  useEffect(() => {
    let gone = false;
    void modelStates()
      .then((states) => {
        const state = states.find(({ item }) => item.id === 'upscale');
        if (gone || !state || state.onDevice.length) return;
        setBytes(modelBytes(state.current));
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);
  return bytes;
}

/** How a larger photo is made: by the resize alone, or by the model on the device. */
export function MadeSection({
  sizing,
  plan,
  blank,
  onChange,
}: {
  sizing: ImageSizing;
  plan: ImageSizePlan;
  /** The bottom is a canvas made here: the model has nothing to bring back. */
  blank: boolean;
  onChange: (change: Partial<ImageSizing>) => void;
}) {
  const t = useT();
  const method = useId();
  const toGet = useModelToGet();
  const ai = plan.factor > 0;
  const can = plan.grows && !blank && plan.limit !== 'none';

  const said = blank
    ? t(
        'The bottom is a blank canvas, with no detail to bring back. Photos and text on it are drawn again at the new size.',
      )
    : plan.limit === 'none'
      ? t(
          'AI would need a picture larger than this device can edit on the way, so this is made the standard way.',
        )
      : ai && plan.limit === 'two'
        ? t(
            'At 4× the picture would be larger than this device can edit, so AI makes it 2× and the rest is standard.',
          )
        : ai && plan.beyond
          ? t('AI makes it 4×, and the rest is standard.')
          : null;
  const denoises =
    !ai &&
    (sizing.smoothing === 'preserve-details' ||
      (sizing.smoothing === 'automatic' && plan.grows));

  return (
    <Section
      title={t('Enlarging')}
      help={
        <HelpTip label={t('About enlarging')}>
          <p className="m-0">
            {t(
              'AI detail draws in what a small photo lost, on this device. It can bend letters and lines, so standard is better for text, logos and drawings.',
            )}
          </p>
        </HelpTip>
      }
    >
      <ToggleGroup
        aria-label={t('Enlarging')}
        value={[ai ? 'ai' : 'standard']}
        onValueChange={(value) =>
          value[0] && onChange({ ai: value[0] === 'ai' })
        }
        spacing={2}
        className="grid w-full grid-cols-2"
      >
        {[
          { id: 'standard', label: t('Standard', undefined, 'enlarging') },
          { id: 'ai', label: t('AI detail') },
        ].map(({ id, label }) => (
          <ToggleGroupItem
            key={id}
            value={id}
            disabled={id === 'ai' && !can}
            className="h-10 min-w-0 rounded-xl border border-border bg-secondary px-3 font-normal whitespace-nowrap hover:bg-accent aria-pressed:border-brand/55 aria-pressed:bg-brand/15 max-sm:h-11 pointer-coarse:h-11"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {said ? (
        <p
          data-ai-note
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {said}
        </p>
      ) : null}
      {ai && toGet ? (
        <p
          data-ai-download
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t('The first time, its model downloads to this device: {size}.', {
            size: formatBytes(toGet),
          })}
        </p>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-end gap-2">
        <div className="grid min-w-0 gap-1.5">
          <Label
            htmlFor={method}
            className="text-xs font-normal whitespace-nowrap text-muted-foreground"
          >
            {t('Resampling')}
          </Label>
          <NativeSelect
            id={method}
            size="sm"
            value={sizing.smoothing}
            disabled={ai}
            onChange={(event) => onChange({ smoothing: event.target.value })}
            className="w-full max-sm:*:[select]:h-11! pointer-coarse:*:[select]:h-11!"
          >
            {METHODS.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {t(option.label)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <NumberField
          label={t('Reduce Noise')}
          unit="%"
          value={sizing.reduceNoise}
          disabled={!denoises}
          onChange={(value) =>
            onChange({
              reduceNoise: Math.max(0, Math.min(100, value || 0)),
            })
          }
        />
      </div>
    </Section>
  );
}
