'use client';

import type { LayerEffect, PhotoDocument } from '@photo/doc';
import {
  ColorPlaceContext,
  keepPicture,
  type Photo,
  pickPicture,
  SettingRows,
  useT,
  ValueRow,
} from '@photo/editor';
import { isMoreEffect, sameData } from '@photo/engine';
import { ChevronDownIcon, CopyIcon, ImageIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { RowHead } from '../../../shared/ui/row-head';
import { type EffectSetting, effectForm, inPixels } from '../lib/effects';
import { doEffects, openEffect } from '../model/effects';

export const EffectPicture = ({ d }: { d: string }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 20 20"
    className="size-5 shrink-0 fill-none stroke-current stroke-[1.5] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <path d={d} />
  </svg>
);

/** The color a row is told by; the picture of the effect for one of several. */
function Mark({ effect }: { effect: LayerEffect }) {
  const color = effect.values[`${effect.effect}Color`];
  return (
    <span className="relative">
      <EffectPicture d={effectForm(effect.effect).d} />
      {typeof color === 'string' && color !== 'transparent' ? (
        <span
          style={{ background: color }}
          className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar"
        />
      ) : null}
    </span>
  );
}

/** Takes a picture file for an effect's pattern. */
function PictureButton({
  field,
  onPick,
}: {
  field: string;
  onPick: (assetId: string) => void;
}) {
  const t = useT();
  const pick = async () => {
    const file = await pickPicture();
    const kept = file && (await keepPicture(file, file.name));
    if (kept) onPick(kept.assetId);
  };
  return (
    <div data-field={field}>
      <BarChip onClick={() => void pick()}>
        <ImageIcon className="size-4" />
        {t('Picture file…')}
      </BarChip>
    </div>
  );
}

/** Where a color of an effect is on the layer's own step, for the swatch it follows. */
function placeOf(photo: PhotoDocument, holder: string, effect: LayerEffect) {
  return (key: string) => {
    if (effect.at === 0) return key;
    const step = photo.steps.find(({ id }) => id === holder);
    const more = (step?.values.styleMore ?? []) as { of: string }[];
    const among = more.flatMap(({ of }, i) =>
      of === effect.effect ? [i] : [],
    );
    return `styleMore.${among[effect.at - 1]}.${key}`;
  };
}

/** One effect of a layer: what it is told by, its eye, and opened, all it is set by. */
export function EffectRow({
  photo,
  id,
  holder,
  effect,
  opened,
  one,
  together,
}: {
  photo: Photo;
  /** The layer, as the column has it. */
  id: string;
  /** The step its effects are on. */
  holder: string;
  effect: LayerEffect;
  opened: boolean;
  /** What a pixel of the photo is, in % of its shorter side. */
  one: number;
  /** How many others its light is shared with. */
  together: number;
}) {
  const t = useT();
  const formId = useId();
  const [more, setMore] = useState(false);
  const { effect: kind, at, values } = effect;
  const form = effectForm(kind);
  const which = { effect: kind, at };
  const set = (key: string, value: unknown) =>
    doEffects(photo.id, [id], {
      do: 'set',
      ...which,
      values: { [key]: value },
    });
  const place = placeOf(photo, holder, effect);
  // What it shows by: the switch, which is not one of its settings.
  const all = { ...values, [kind]: true };
  const settings = [...form.first, ...(more ? form.more : [])].filter(
    ({ spec }) => spec.visible?.(all) !== false,
  );
  const row = ({ key, spec, short }: EffectSetting) => {
    if (spec.type === 'asset') {
      return (
        <PictureButton
          key={key}
          field={key}
          onPick={(assetId) => set(key, assetId)}
        />
      );
    }
    const length = spec.type === 'number' && spec.of ? one : 1;
    const shown = inPixels(spec, one);
    const value = length === 1 ? values[key] : Number(values[key]) / length;
    return (
      <ColorPlaceContext key={key} value={{ stepId: holder, at: place(key) }}>
        <ValueRow
          id={`${formId}-${key}`}
          field={key}
          spec={shown}
          short={short}
          value={value}
          values={all}
          changed={sameData(values[key], spec.default) ? undefined : 'value'}
          onChange={(next) =>
            set(key, length === 1 ? next : Number(next) * length)
          }
          onReset={() => set(key, spec.default)}
        />
      </ColorPlaceContext>
    );
  };
  return (
    <div data-effect={kind} data-at={at}>
      <RowHead
        mark={<Mark effect={effect} />}
        name={t(form.name)}
        open={opened}
        hidden={effect.hidden}
        onOpen={() =>
          openEffect(opened ? null : { photoId: photo.id, id, ...which })
        }
        onHide={() =>
          doEffects(photo.id, [id], {
            do: 'hide',
            ...which,
            hidden: !effect.hidden,
          })
        }
      />
      {opened ? (
        <div className="grid grid-cols-1 gap-2 pb-3">
          <SettingRows>{settings.map(row)}</SettingRows>
          {together > 0 && values[`${kind}Global`] === true ? (
            <p
              data-light-together
              className="text-2xs text-muted-foreground [overflow-wrap:anywhere]"
            >
              {together === 1
                ? t('Its light turns another effect with it.')
                : t('Its light turns {count} other effects with it.', {
                    count: together,
                  })}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1">
            <BarChip pressed={more} onClick={() => setMore(!more)}>
              <ChevronDownIcon className="size-4" />
              {t('More settings')}
            </BarChip>
            {isMoreEffect(kind) ? (
              <BarChip
                onClick={() =>
                  doEffects(photo.id, [id], { do: 'copy', ...which })
                }
              >
                <CopyIcon className="size-4" />
                {t('Duplicate')}
              </BarChip>
            ) : null}
            <BarChip
              onClick={() => {
                openEffect(null);
                doEffects(photo.id, [id], { do: 'remove', ...which });
              }}
            >
              <Trash2Icon className="size-4" />
              {t('Remove')}
            </BarChip>
          </div>
        </div>
      ) : null}
    </div>
  );
}
