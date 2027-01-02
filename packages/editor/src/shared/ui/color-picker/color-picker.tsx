'use client';

import { hexOfRgb, hsbOf, rgbOfHex, rgbOfHsb } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { IconButton, inputClass, NumberInput } from '@photo/ui-fields';
import { BanIcon, PipetteIcon, PlusIcon, Settings2Icon } from 'lucide-react';
import { useContext, useState } from 'react';

import { msg, useT } from '../../i18n';
import { cn } from '../../lib/utils';
import { useRecentColors } from './recent';
import { type ColorPlaceOf, ColorSourcesContext, useFollowed } from './sources';
import { ColorSwatchButton } from './swatches';
import { Track } from './track';

type Hsb = readonly [hue: number, saturation: number, brightness: number];

const hsbOfHex = (hex: string): Hsb => hsbOf(...rgbOfHex(hex));
const hexOf = ([h, s, b]: Hsb) => hexOfRgb(rgbOfHsb(h, s, b).map(Math.round));

const HUES =
  'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)';

type Mode = 'hex' | 'rgb' | 'hsb';
const MODES: readonly { mode: Mode; name: string }[] = [
  { mode: 'hex', name: 'HEX' },
  { mode: 'rgb', name: 'RGB' },
  { mode: 'hsb', name: 'HSB' },
];
const PARTS = {
  rgb: [
    { name: msg('Red'), most: 255 },
    { name: msg('Green'), most: 255 },
    { name: msg('Blue'), most: 255 },
  ],
  hsb: [
    { name: msg('Hue'), most: 360 },
    { name: msg('Saturation'), most: 100 },
    { name: msg('Brightness'), most: 100 },
  ],
} as const;

/** A row of colors under its name; nothing where there are none. */
function Row({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode[];
}) {
  if (!children.length) return null;
  return (
    <section aria-label={name} className="grid grid-cols-1 gap-1.5">
      <h3 className="m-0 text-xs font-normal whitespace-nowrap text-muted-foreground">
        {name}
      </h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

/**
 * Any color: over a field and a strip, by numbers, the photo's own, one
 * kept by name, one picked lately, or one off the photo.
 */
export function ColorPicker({
  value: given,
  alpha,
  place,
  onChange: change,
  onDrop,
}: {
  value: string;
  /** It may be none; `part`: and seen through in part. */
  alpha: boolean | 'part';
  place?: ColorPlaceOf;
  onChange: (value: string) => void;
  /** The photo is to be pressed, or something else opened: the picker is in the way. */
  onDrop: () => void;
}) {
  const t = useT();
  const sources = useContext(ColorSourcesContext);
  const recent = useRecentColors();
  const none = given === 'transparent';
  // The color, and how much of it shows, each kept as the other changes.
  const value = none ? given : given.slice(0, 7);
  const seen = given.length === 9 ? given.slice(7) : '';
  const onChange = (next: string) =>
    change(next.length === 7 && alpha === 'part' ? next + seen : next);
  const [mode, setMode] = useState<Mode>('hex');
  const [draft, setDraft] = useState<string | null>(null);
  // A gray has no hue, black no saturation: those of the hand are kept.
  const [held, setHeld] = useState<Hsb>(() =>
    hsbOfHex(none ? '#ffffff' : value),
  );
  const [heldFor, setHeldFor] = useState(value);
  if (heldFor !== value) {
    setHeldFor(value);
    if (!none && hexOf(held) !== value.toLowerCase()) setHeld(hsbOfHex(value));
  }
  const [hue, saturation, brightness] = held;
  const set = (next: Hsb) => {
    setHeld(next);
    const hex = hexOf(next);
    if (hex !== value) onChange(hex);
  };
  const followed = useFollowed(place);
  const parts = (mode === 'rgb' ? rgbOfHex(hexOf(held)) : held).map(Math.round);
  const swatches = sources?.swatches ?? [];
  return (
    <div data-color-picker className="grid grid-cols-1 gap-3">
      <Track
        flat
        label={t('Saturation and brightness')}
        said={t('Saturation {saturation}, brightness {brightness}', {
          saturation: Math.round(saturation),
          brightness: Math.round(brightness),
        })}
        spot={{ x: saturation / 100, y: brightness / 100 }}
        color={hexOf(held)}
        style={{
          backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hexOf([hue, 100, 100])})`,
        }}
        className="h-36"
        onChange={({ x, y }) => set([hue, x * 100, y * 100])}
      />
      <Track
        label={t('Hue')}
        said={`${Math.round(hue)}°`}
        spot={{ x: hue / 360, y: 0.5 }}
        color={hexOf([hue, 100, 100])}
        style={{ backgroundImage: HUES }}
        className="h-4 rounded-full pointer-coarse:h-7"
        // The strip's end is its start again.
        onChange={({ x }) =>
          set([Math.min(359.9, x * 360), saturation, brightness])
        }
      />
      <div className="flex items-center gap-1.5">
        {sources?.drop ? (
          <IconButton
            label={t('Pick from the photo')}
            icon={<PipetteIcon />}
            onClick={() => {
              onDrop();
              sources.drop?.(onChange);
            }}
            className="shrink-0 pointer-coarse:size-11"
          />
        ) : null}
        <NativeSelect
          size="sm"
          aria-label={t('How the color is written')}
          value={mode}
          onChange={(event) => setMode(event.target.value as Mode)}
          className="shrink-0"
        >
          {MODES.map((each) => (
            <NativeSelectOption key={each.mode} value={each.mode}>
              {each.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {mode === 'hex' ? (
          <input
            aria-label="HEX"
            className={cn(inputClass, 'min-w-0 flex-1 uppercase')}
            value={draft ?? (none ? '' : value)}
            placeholder={none ? t('None') : undefined}
            onChange={(event) => {
              const text = event.target.value.trim();
              setDraft(text);
              const hex = text.startsWith('#') ? text : `#${text}`;
              if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
            }}
            onBlur={() => setDraft(null)}
          />
        ) : (
          PARTS[mode].map(({ name, most }, i) => (
            <NumberInput
              key={name}
              label={t(name)}
              value={parts[i]}
              min={0}
              max={most}
              step={1}
              onChange={(n) => {
                const next = parts.map((part, k) => (k === i ? n : part));
                set(
                  mode === 'rgb'
                    ? hsbOf(next[0], next[1], next[2])
                    : [next[0], next[1], next[2]],
                );
              }}
              className="min-w-0 flex-1 [&>input]:px-1.5 [&>input]:text-center"
            />
          ))
        )}
        {alpha ? (
          <IconButton
            label={t('No color')}
            icon={<BanIcon />}
            aria-pressed={none}
            onClick={() => onChange(none ? hexOf(held) : 'transparent')}
            className="shrink-0 pointer-coarse:size-11"
          />
        ) : null}
      </div>
      {alpha === 'part' && !none ? (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true">{t('Opacity')}</span>
          <NumberInput
            label={t('Opacity')}
            value={seen ? Math.round(Number.parseInt(seen, 16) / 2.55) : 100}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(shown) =>
              change(
                shown >= 100
                  ? value
                  : value +
                      Math.round(shown * 2.55)
                        .toString(16)
                        .padStart(2, '0'),
              )
            }
            className="w-20"
          />
        </div>
      ) : null}
      <Row name={t('The photo’s colors')}>
        {(sources?.photo ?? []).map((color) => (
          <ColorSwatchButton
            key={color}
            color={color}
            label={t('Color {color}', { color })}
            selected={!followed && color === value}
            onClick={() => onChange(color)}
          />
        ))}
      </Row>
      {sources?.keep || swatches.length ? (
        <Row name={t('Swatches')}>
          {[
            ...swatches.map((swatch) => (
              <ColorSwatchButton
                key={swatch.id}
                color={swatch.color}
                label={swatch.name}
                global={swatch.global}
                selected={followed === swatch.id}
                onClick={() =>
                  place
                    ? sources?.put(place, swatch.id)
                    : onChange(swatch.color)
                }
              />
            )),
            ...(sources?.keep && !none
              ? [
                  <Button
                    key="keep"
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={t('Keep this color')}
                    title={t('Keep this color')}
                    onClick={() => sources.keep?.(value)}
                    className="size-6 rounded-lg pointer-coarse:size-11 [&_svg]:size-3.5"
                  >
                    <PlusIcon />
                  </Button>,
                ]
              : []),
            ...(sources?.manage && swatches.length
              ? [
                  <Button
                    key="manage"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('Change the swatches')}
                    title={t('Change the swatches')}
                    onClick={() => {
                      onDrop();
                      sources.manage?.();
                    }}
                    className="size-6 rounded-lg pointer-coarse:size-11 [&_svg]:size-3.5"
                  >
                    <Settings2Icon />
                  </Button>,
                ]
              : []),
          ]}
        </Row>
      ) : null}
      <Row name={t('Picked lately')}>
        {recent.map((color) => (
          <ColorSwatchButton
            key={color}
            color={color}
            label={t('Color {color}', { color })}
            selected={false}
            onClick={() => onChange(color)}
          />
        ))}
      </Row>
    </div>
  );
}
