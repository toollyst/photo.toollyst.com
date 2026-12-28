'use client';

import {
  type Anchor,
  DEFAULT_WATERMARK,
  type ExportSettings,
  SCREEN_SCALE_SETS,
  type ScreenScale,
  type Watermark,
} from '@photo/doc';
import { ANCHOR_OPTIONS, sameData } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import { toast } from '@photo/ui/components/toast';
import { useId, useRef } from 'react';

import { logoOfFile } from '../../../features/download-image';
import { ColorControl } from '../../../features/step-form';
import { msg, translate, useT } from '../../../shared/i18n';
import { pickFiles } from '../../../shared/lib/pick-files';
import { cn } from '../../../shared/lib/utils';
import { Section } from '../../../shared/ui/split-dialog';
import { isLossy } from '../lib/words';
import { ChoiceRow, NumberRow, Row, SliderRow, SwitchRow } from './rows';

type Change = (change: Partial<ExportSettings>) => void;
type Part = { settings: ExportSettings; onChange: Change };

const FORMATS = [
  { value: 'jpeg', label: 'JPEG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
  { value: 'avif', label: 'AVIF' },
  { value: 'tiff', label: 'TIFF' },
  { value: 'pdf', label: msg('One PDF') },
] as const;

const SPACES = [
  { value: 'srgb', label: 'sRGB' },
  { value: 'display-p3', label: 'Display P3' },
  { value: 'adobe-rgb', label: 'Adobe RGB' },
  { value: 'prophoto-rgb', label: 'ProPhoto RGB' },
] as const;

const BITS = {
  png: ['auto', '8', '16'],
  tiff: ['auto', '8', '16', '32'],
} as const;

function FilePart({ settings, onChange }: Part) {
  const t = useT();
  const { format, quality, limitKB, colorSpace, bits } = settings;
  const depths = format === 'png' || format === 'tiff' ? BITS[format] : null;
  const hasSpace = ['jpeg', 'keep', 'png', 'avif', 'tiff'].includes(format);
  return (
    <Section title={t('File')}>
      <div className="flex flex-col">
        <ChoiceRow
          label={t('Format')}
          value={format === 'keep' ? 'jpeg' : format}
          options={FORMATS}
          onChange={(next) => onChange({ format: next })}
        />
        {isLossy(settings) ? (
          <SliderRow
            label={t('Quality')}
            value={quality}
            onChange={(next) => onChange({ quality: next })}
          />
        ) : null}
        {isLossy(settings) && format !== 'pdf' ? (
          <>
            <SwitchRow
              label={t('Keep under a size')}
              checked={limitKB !== null}
              onChange={(on) => onChange({ limitKB: on ? 500 : null })}
            />
            {limitKB !== null ? (
              <NumberRow
                label={t('At most')}
                value={limitKB}
                min={5}
                max={50_000}
                unit="KB"
                onChange={(next) => onChange({ limitKB: next })}
              />
            ) : null}
          </>
        ) : null}
        {depths ? (
          <ChoiceRow
            label={t('Bits a channel')}
            value={String(bits)}
            options={depths.map((value) => ({
              value: value as string,
              label: value === 'auto' ? msg('As the photo') : value,
            }))}
            onChange={(next) =>
              onChange({
                bits: next === 'auto' ? 'auto' : (Number(next) as 8 | 16 | 32),
              })
            }
          />
        ) : null}
        {hasSpace ? (
          <ChoiceRow
            label={t('Color space')}
            value={colorSpace as (typeof SPACES)[number]['value']}
            options={SPACES}
            onChange={(next) => onChange({ colorSpace: next })}
          />
        ) : null}
      </div>
    </Section>
  );
}

const FITS = [
  { value: 'none', label: msg('As it is') },
  { value: 'long', label: msg('Long side') },
  { value: 'short', label: msg('Short side') },
  { value: 'box', label: msg('Within a box') },
  { value: 'megapixels', label: msg('Megapixels') },
  { value: 'percent', label: msg('Percent') },
] as const;

const UNITS = [
  { value: 'px', label: 'px' },
  { value: 'in', label: 'in' },
  { value: 'cm', label: 'cm' },
  { value: 'mm', label: 'mm' },
] as const;

type Pieces = 'one' | keyof typeof SCREEN_SCALE_SETS | 'grid' | 'own';

const PIECES = [
  { value: 'one', label: msg('One file') },
  { value: 'grid', label: msg('Cut in a grid') },
  { value: 'web', label: '1× 2×' },
  { value: 'ios', label: 'iOS 1× 2× 3×' },
  { value: 'android', label: 'Android' },
] as const;

function piecesOf({ screens, split }: ExportSettings): Pieces {
  if (split) return 'grid';
  if (!screens?.length) return 'one';
  const set = Object.entries(SCREEN_SCALE_SETS).find(([, scales]) =>
    sameData(scales, screens),
  );
  return (set?.[0] as Pieces | undefined) ?? 'own';
}

function SizePart({ settings, onChange }: Part) {
  const t = useT();
  const { size, ppi, split } = settings;
  const pieces = piecesOf(settings);
  const isWhole = pieces === 'one' || pieces === 'grid';
  const change = (next: Partial<ExportSettings['size']>) =>
    onChange({ size: { ...size, ...next } });
  const lengths = {
    long: [['long', t('Pixels on it')]],
    short: [['short', t('Pixels on it')]],
    box: [
      ['width', t('Width')],
      ['height', t('Height')],
    ],
  } as const;
  const isLength =
    size.fit === 'long' || size.fit === 'short' || size.fit === 'box';
  return (
    <Section title={t('Size')}>
      <div className="flex flex-col">
        <ChoiceRow
          label={t('Files of a photo')}
          value={pieces}
          options={
            pieces === 'own'
              ? [...PIECES, { value: 'own' as const, label: msg('Own scales') }]
              : (PIECES as readonly { value: Pieces; label: string }[])
          }
          onChange={(next) =>
            onChange({
              split: next === 'grid' ? { columns: 3, rows: 1 } : null,
              screens:
                next in SCREEN_SCALE_SETS
                  ? ([
                      ...SCREEN_SCALE_SETS[
                        next as keyof typeof SCREEN_SCALE_SETS
                      ],
                    ] as ScreenScale[])
                  : null,
            })
          }
        />
        {split ? (
          <Row label={t('Columns × rows')}>
            <div className="flex w-36 items-center gap-1.5">
              <NumberInputs split={split} onChange={onChange} />
            </div>
          </Row>
        ) : null}
        {isWhole ? (
          <>
            <ChoiceRow
              label={t('Size by')}
              value={
                (size.fit === 'dimensions'
                  ? 'long'
                  : size.fit) as (typeof FITS)[number]['value']
              }
              options={FITS}
              onChange={(fit) => change({ fit })}
            />
            {isLength
              ? lengths[size.fit as keyof typeof lengths].map(
                  ([key, label]) => (
                    <NumberRow
                      key={key}
                      label={size.unit === 'px' ? label : t('Length')}
                      value={size[key]}
                      min={0.1}
                      max={300_000}
                      unit={size.unit}
                      onChange={(next) => change({ [key]: next })}
                    />
                  ),
                )
              : null}
            {isLength ? (
              <ChoiceRow
                label={t('Unit')}
                value={size.unit}
                options={UNITS}
                onChange={(unit) => change({ unit })}
              />
            ) : null}
            {size.fit === 'megapixels' ? (
              <NumberRow
                label={t('Megapixels')}
                value={size.megapixels}
                min={0.01}
                max={10_000}
                step={0.5}
                unit="MP"
                onChange={(megapixels) => change({ megapixels })}
              />
            ) : null}
            {size.fit === 'percent' ? (
              <NumberRow
                label={t('Percent')}
                value={size.percent}
                min={1}
                max={10_000}
                unit="%"
                onChange={(percent) => change({ percent })}
              />
            ) : null}
            {size.fit !== 'none' && size.fit !== 'percent' ? (
              <SwitchRow
                label={t('Make smaller ones larger')}
                checked={size.enlarge}
                onChange={(enlarge) => change({ enlarge })}
              />
            ) : null}
          </>
        ) : null}
        <NumberRow
          label={t('Resolution')}
          value={ppi}
          min={1}
          max={2400}
          unit="ppi"
          onChange={(next) => onChange({ ppi: next })}
        />
      </div>
    </Section>
  );
}

function NumberInputs({
  split,
  onChange,
}: {
  split: { columns: number; rows: number };
  onChange: Change;
}) {
  const t = useT();
  const field = (key: 'columns' | 'rows', label: string) => (
    <Input
      type="number"
      aria-label={label}
      min={1}
      max={10}
      value={split[key]}
      onChange={(event) => {
        const count = Math.max(1, Math.min(10, Number(event.target.value)));
        const next = { ...split, [key]: Math.round(count) };
        onChange({ split: next });
      }}
      className="h-8 min-w-0 pointer-coarse:h-11"
    />
  );
  return (
    <>
      {field('columns', t('Columns'))}
      <span aria-hidden className="text-muted-foreground">
        ×
      </span>
      {field('rows', t('Rows'))}
    </>
  );
}

const SHARPEN = [
  { value: 'none', label: msg('None') },
  { value: 'screen', label: msg('Screen') },
  { value: 'matte', label: msg('Matte paper') },
  { value: 'glossy', label: msg('Glossy paper') },
] as const;

const AMOUNTS = [
  { value: 'low', label: msg('Low') },
  { value: 'standard', label: msg('Standard') },
  { value: 'high', label: msg('High') },
] as const;

function SharpenPart({ settings, onChange }: Part) {
  const t = useT();
  const { sharpen } = settings;
  return (
    <Section title={t('Sharpen')}>
      <div className="flex flex-col">
        <ChoiceRow
          label={t('Sharpen for')}
          value={sharpen.for}
          options={SHARPEN}
          onChange={(next) => onChange({ sharpen: { ...sharpen, for: next } })}
        />
        {sharpen.for !== 'none' ? (
          <ChoiceRow
            label={t('Amount')}
            value={sharpen.amount}
            options={AMOUNTS}
            onChange={(amount) => onChange({ sharpen: { ...sharpen, amount } })}
          />
        ) : null}
      </div>
    </Section>
  );
}

const TOKENS = [
  { token: '{name}', label: msg('Name') },
  { token: '{n:3}', label: msg('Number') },
  { token: '{taken}', label: msg('Date taken') },
  { token: '{date}', label: msg('Today') },
  { token: '{title}', label: msg('Title') },
  { token: '{camera}', label: msg('Camera') },
] as const;

function NamePart({ settings, onChange }: Part) {
  const t = useT();
  const { naming } = settings;
  const ref = useRef<HTMLInputElement>(null);
  const add = (token: string) => {
    const input = ref.current;
    const { template } = naming;
    const from = input?.selectionStart ?? template.length;
    const to = input?.selectionEnd ?? from;
    onChange({
      naming: {
        ...naming,
        template: `${template.slice(0, from)}${token}${template.slice(to)}`,
      },
    });
  };
  return (
    <Section title={t('File names')}>
      <Input
        ref={ref}
        aria-label={t('File names')}
        value={naming.template}
        onChange={(event) =>
          onChange({ naming: { ...naming, template: event.target.value } })
        }
        className="h-8 font-mono text-xs pointer-coarse:h-11"
      />
      <div className="flex flex-wrap gap-1.5">
        {TOKENS.map(({ token, label }) => (
          <Button
            key={token}
            type="button"
            variant="outline"
            size="sm"
            // The place in the words stays where it is.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => add(token)}
            className="h-7 px-2.5 text-xs pointer-coarse:h-11"
          >
            {t(label)}
          </Button>
        ))}
      </div>
      {/\{n(:\d+)?\}/.test(naming.template) ? (
        <NumberRow
          label={t('Numbers from')}
          value={naming.start}
          min={0}
          max={1_000_000}
          onChange={(start) => onChange({ naming: { ...naming, start } })}
        />
      ) : null}
    </Section>
  );
}

const MARKS = [
  { value: 'none', label: msg('None') },
  { value: 'text', label: msg('Text') },
  { value: 'picture', label: msg('Picture') },
] as const;

/** Where on the photo a watermark is, of nine places. */
function AnchorGrid({
  value,
  onChange,
}: {
  value: Anchor;
  onChange: (value: Anchor) => void;
}) {
  const t = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t('Position')}
      className="grid w-24 grid-cols-3 gap-1 rounded-lg bg-muted p-1.5 pointer-coarse:w-40"
    >
      {ANCHOR_OPTIONS.map((option) => (
        // biome-ignore lint/a11y/useSemanticElements: nine places in their places, each a press
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={t(option.label)}
          onClick={() => onChange(option.value as Anchor)}
          className={cn(
            'h-4.5 rounded-sm bg-background outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring pointer-coarse:h-11',
            option.value === value && 'bg-primary hover:bg-primary',
          )}
        />
      ))}
    </div>
  );
}

function WatermarkPart({ settings, onChange }: Part) {
  const t = useT();
  const id = useId();
  const mark = settings.watermark;
  const kind = !mark ? 'none' : mark.logo || mark.picture ? 'picture' : 'text';
  const change = (next: Partial<Watermark>) =>
    mark && onChange({ watermark: { ...mark, ...next } });
  const pick = async () => {
    const [file] = await pickFiles({ accept: 'image/*', multiple: false });
    if (!file) return;
    try {
      const logo = await logoOfFile(file);
      onChange({
        watermark: {
          ...(mark ?? DEFAULT_WATERMARK),
          // As large as a mark of words isn't: a share of the photo's width.
          size: mark?.logo || mark?.picture ? mark.size : 20,
          text: null,
          picture: null,
          logo,
        },
      });
    } catch {
      toast.add({
        type: 'error',
        title: translate('This picture couldn’t be read'),
      });
    }
  };
  return (
    <Section title={t('Watermark')}>
      <div className="flex flex-col gap-1">
        <ChoiceRow
          label={t('Watermark')}
          value={kind}
          options={MARKS}
          onChange={(next) => {
            if (next === 'none') onChange({ watermark: null });
            else if (next === 'picture') void pick();
            else {
              onChange({
                watermark: {
                  ...DEFAULT_WATERMARK,
                  ...(mark
                    ? { anchor: mark.anchor, opacity: mark.opacity }
                    : {}),
                },
              });
            }
          }}
        />
        {mark && kind === 'text' ? (
          <>
            <Input
              aria-label={t('Watermark text')}
              value={mark.text ?? ''}
              onChange={(event) => change({ text: event.target.value })}
              className="h-8 pointer-coarse:h-11"
            />
            <Row label={t('Color')}>
              <ColorControl
                id={`${id}-color`}
                spec={{ label: 'Color', alpha: false }}
                value={mark.color}
                onChange={(color) => change({ color })}
              />
            </Row>
            <SwitchRow
              label={t('Shadow')}
              checked={mark.shadow}
              onChange={(shadow) => change({ shadow })}
            />
          </>
        ) : null}
        {mark && kind === 'picture' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void pick()}
            className="self-start pointer-coarse:h-11"
          >
            {t('Another picture…')}
          </Button>
        ) : null}
        {mark ? (
          <>
            <SliderRow
              label={t('Size')}
              value={mark.size}
              max={kind === 'picture' ? 100 : 40}
              unit="%"
              onChange={(size) => change({ size })}
            />
            <SliderRow
              label={t('Opacity')}
              value={mark.opacity}
              unit="%"
              onChange={(opacity) => change({ opacity })}
            />
            <SliderRow
              label={t('From the edge')}
              value={mark.inset}
              min={0}
              max={25}
              unit="%"
              onChange={(inset) => change({ inset })}
            />
            <Row label={t('Position')}>
              <AnchorGrid
                value={mark.anchor}
                onChange={(anchor) => change({ anchor })}
              />
            </Row>
          </>
        ) : null}
      </div>
    </Section>
  );
}

const METADATA = [
  { value: 'none', label: msg('Nothing') },
  { value: 'copyright', label: msg('Who made it') },
  { value: 'all', label: msg('What I wrote') },
  { value: 'camera', label: msg('That and the camera') },
] as const;

function InfoPart({ settings, onChange }: Part) {
  const t = useT();
  const { metadata, place, format } = settings;
  return (
    <Section title={t('Information in the file')}>
      <div className="flex flex-col">
        <ChoiceRow
          label={t('Include')}
          value={metadata}
          options={METADATA}
          onChange={(next) => onChange({ metadata: next })}
        />
        {metadata !== 'none' && format !== 'pdf' ? (
          <SwitchRow
            label={t('Where it was taken')}
            checked={place}
            onChange={(next) => onChange({ place: next })}
          />
        ) : null}
      </div>
    </Section>
  );
}

/** Everything a file is made by. */
export function ExportSettingsForm(props: Part) {
  return (
    <>
      <FilePart {...props} />
      <SizePart {...props} />
      <SharpenPart {...props} />
      <NamePart {...props} />
      <WatermarkPart {...props} />
      <InfoPart {...props} />
    </>
  );
}
