'use client';

import {
  type BeforeAfterSettings,
  BOOK_LAYOUTS,
  BOOK_SIZES,
  type BookSettings,
  type BookText,
  onPaper,
  PAPERS,
  type PaperName,
  type PrintPhoto,
  type PrintSettings,
  type PrintUnit,
  type SlideshowSettings,
  type SlideText,
  type TitleSlide,
  type WebGallerySettings,
} from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { Textarea } from '@photo/ui/components/textarea';
import { MusicIcon, PlusIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { msg, useT } from '../../../shared/i18n';
import {
  ChoiceRow,
  NumberRow,
  Row,
  SliderRow,
  SwitchRow,
} from '../../../shared/ui/setting-rows';
import { Section } from '../../../shared/ui/split-dialog';
import { AnchorGrid, ColorRow, TextRow, TokenField } from './rows';

/*
 * What can be set of a print, a book, a slideshow, a gallery and a picture
 * before and after: each its own form over the same rows.
 */

type Change<Settings> = (change: Partial<Settings>) => void;
export type Part<Settings> = { settings: Settings; onChange: Change<Settings> };

export const Rows = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col gap-1">{children}</div>
);

const UNITS = [
  { value: 'mm', label: 'mm' },
  { value: 'cm', label: 'cm' },
  { value: 'in', label: 'in' },
] as const;

const INCH: Record<PrintUnit, number> = { in: 1, cm: 2.54, mm: 25.4 };
/** As long as a paper may be, in inches. */
const LONGEST = 100;

type Page = PrintSettings['page'];

/** A size of the person's own, in the unit they pick. */
function OwnSize({
  page,
  onChange,
}: {
  page: Page;
  onChange: (page: Page) => void;
}) {
  const t = useT();
  const side = (key: 'width' | 'height', label: string) => (
    <NumberRow
      label={label}
      value={Math.round(page[key] * 1000) / 1000}
      min={0.5 * INCH[page.unit]}
      max={LONGEST * INCH[page.unit]}
      step={page.unit === 'mm' ? 1 : 0.1}
      unit={page.unit}
      onChange={(next) => onChange({ ...page, [key]: next })}
    />
  );
  return (
    <>
      {side('width', t('Width'))}
      {side('height', t('Height'))}
      <ChoiceRow
        label={t('Unit')}
        value={page.unit}
        options={UNITS}
        onChange={(unit) => {
          const as = (length: number) =>
            Math.round((length / INCH[page.unit]) * INCH[unit] * 1000) / 1000;
          onChange({ width: as(page.width), height: as(page.height), unit });
        }}
      />
    </>
  );
}

const OWN = 'own';

/** The paper's name, lying or standing; `own` when it has none. */
const nameOfPaper = (page: Page): PaperName | typeof OWN =>
  (Object.keys(PAPERS) as PaperName[]).find((name) => {
    const { width, height, unit } = PAPERS[name];
    return (
      unit === page.unit &&
      ((width === page.width && height === page.height) ||
        (width === page.height && height === page.width))
    );
  }) ?? OWN;

/** Steps of a length in its unit. */
const stepOf = (unit: PrintUnit) =>
  unit === 'mm' ? 1 : unit === 'cm' ? 0.1 : 0.05;

function LengthRow({
  label,
  value,
  unit,
  most = 10,
  onChange,
}: {
  label: string;
  value: number;
  unit: PrintUnit;
  /** In inches. */
  most?: number;
  onChange: (value: number) => void;
}) {
  return (
    <NumberRow
      label={label}
      value={Math.round(value * 1000) / 1000}
      min={0}
      max={most * INCH[unit]}
      step={stepOf(unit)}
      unit={unit}
      onChange={onChange}
    />
  );
}

const FITS = [
  { value: 'fit', label: msg('Whole') },
  { value: 'fill', label: msg('Fill the place') },
] as const;

const FORMATS = [
  { value: 'pdf', label: 'PDF' },
  { value: 'jpeg', label: 'JPEG' },
] as const;

export const QUALITY = msg('Quality');

/** A caption under each photo: none while it says nothing. */
function CaptionPart({
  caption,
  onChange,
}: {
  caption: PrintSettings['caption'];
  onChange: (caption: PrintSettings['caption']) => void;
}) {
  const t = useT();
  const from = caption ?? { text: '', size: 9, color: '#000000' };
  return (
    <Section title={t('Under each photo')}>
      <TokenField
        label={t('Words under each photo')}
        value={from.text}
        onChange={(text) => onChange({ ...from, text })}
      />
      {from.text ? (
        <Rows>
          <NumberRow
            label={t('Letters')}
            value={from.size}
            min={1}
            max={200}
            unit="pt"
            onChange={(size) => onChange({ ...from, size })}
          />
          <ColorRow
            label={t('Color')}
            value={from.color}
            onChange={(color) => onChange({ ...from, color })}
          />
        </Rows>
      ) : null}
    </Section>
  );
}

const LAYOUTS = [
  { value: 'grid', label: msg('Grid') },
  { value: 'all', label: msg('All on a page') },
  { value: 'cells', label: msg('Package') },
  { value: 'tiles', label: msg('Across sheets') },
] as const;

const GUIDES = [
  { value: 'none', label: msg('None') },
  { value: 'lines', label: msg('Lines') },
  { value: 'marks', label: msg('Marks') },
] as const;

const PAPER_SHARPEN = [
  { value: 'none', label: msg('None') },
  { value: 'matte', label: msg('Matte paper') },
  { value: 'glossy', label: msg('Glossy paper') },
] as const;

const AMOUNTS = [
  { value: 'low', label: msg('Low') },
  { value: 'standard', label: msg('Standard') },
  { value: 'high', label: msg('High') },
] as const;

export function PrintForm({ settings, onChange }: Part<PrintSettings>) {
  const t = useT();
  const { page, margins, spacing, border, plate, sharpen, adjust } = settings;
  const { unit } = page;
  const to = (next: Page) => onChange(onPaper(settings, next));
  const paper = nameOfPaper(page);
  const isWide = page.width > page.height;
  const cells =
    settings.layout === 'cells'
      ? settings.cells.length
      : settings.rows * settings.columns;
  const side = (key: keyof typeof margins, label: string) => (
    <LengthRow
      label={label}
      value={margins[key]}
      unit={unit}
      onChange={(next) => onChange({ margins: { ...margins, [key]: next } })}
    />
  );
  return (
    <>
      <Section title={t('Paper')}>
        <Rows>
          <ChoiceRow
            label={t('Size')}
            value={paper}
            options={[
              ...(Object.keys(PAPERS) as PaperName[]).map((name) => ({
                value: name,
                label: name,
              })),
              { value: OWN, label: msg('My own') },
            ]}
            onChange={(name) => {
              if (name === OWN) {
                // Just off a paper by name, so it is one's own to set.
                return to({ ...page, height: page.height + 0.001 });
              }
              const { width, height, unit } = PAPERS[name];
              to(
                isWide
                  ? { width: height, height: width, unit }
                  : { width, height, unit },
              );
            }}
          />
          {paper === OWN ? <OwnSize page={page} onChange={to} /> : null}
          <SwitchRow
            label={t('Lying')}
            checked={isWide}
            onChange={(wide) => {
              if (wide !== isWide)
                to({ ...page, width: page.height, height: page.width });
            }}
          />
        </Rows>
      </Section>
      <Section title={t('Layout')}>
        <Rows>
          <ChoiceRow
            label={t('Photos')}
            value={settings.layout}
            options={LAYOUTS.filter(
              ({ value }) => value !== 'cells' || settings.cells.length,
            )}
            onChange={(layout) => onChange({ layout })}
          />
          {settings.layout === 'grid' ? (
            <>
              <NumberRow
                label={t('Rows')}
                value={settings.rows}
                min={1}
                max={100}
                onChange={(rows) => onChange({ rows: Math.round(rows) })}
              />
              <NumberRow
                label={t('Columns')}
                value={settings.columns}
                min={1}
                max={100}
                onChange={(columns) =>
                  onChange({ columns: Math.round(columns) })
                }
              />
            </>
          ) : null}
          {settings.layout === 'tiles' ? (
            <>
              <NumberRow
                label={t('Put together, wide')}
                value={Math.round(settings.tiles.width * 1000) / 1000}
                min={0.5 * INCH[unit]}
                max={1000 * INCH[unit]}
                step={stepOf(unit)}
                unit={unit}
                onChange={(width) =>
                  onChange({ tiles: { ...settings.tiles, width } })
                }
              />
              <LengthRow
                label={t('Overlap')}
                value={settings.tiles.overlap}
                unit={unit}
                onChange={(overlap) =>
                  onChange({ tiles: { ...settings.tiles, overlap } })
                }
              />
              <SwitchRow
                label={t('Turn the paper to use fewer')}
                checked={settings.rotate}
                onChange={(rotate) => onChange({ rotate })}
              />
            </>
          ) : null}
          {settings.layout === 'cells' || settings.layout === 'tiles' ? null : (
            <LengthRow
              label={t('Between')}
              value={spacing.x}
              unit={unit}
              onChange={(x) => onChange({ spacing: { x, y: x } })}
            />
          )}
          {settings.layout === 'tiles' ? null : (
            <>
              <ChoiceRow
                label={t('Each photo')}
                value={settings.fit}
                options={FITS}
                onChange={(fit) => onChange({ fit })}
              />
              <SwitchRow
                label={t('Turn it if larger')}
                checked={settings.rotate}
                onChange={(rotate) => onChange({ rotate })}
              />
            </>
          )}
          {(settings.layout === 'grid' || settings.layout === 'cells') &&
          cells > 1 ? (
            <SwitchRow
              label={t('One photo a page')}
              checked={settings.repeat}
              onChange={(repeat) => onChange({ repeat })}
            />
          ) : null}
        </Rows>
      </Section>
      <Section title={t('Margins')}>
        <Rows>
          {side('top', t('Top'))}
          {side('right', t('Right'))}
          {side('bottom', t('Bottom'))}
          {side('left', t('Left'))}
        </Rows>
      </Section>
      <Section title={t('Page')}>
        <Rows>
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
          {settings.layout === 'tiles' ? null : (
            <SwitchRow
              label={t('Line round photos')}
              checked={!!border}
              onChange={(on) =>
                onChange({ border: on ? { width: 1, color: '#000000' } : null })
              }
            />
          )}
          {border && settings.layout !== 'tiles' ? (
            <>
              <NumberRow
                label={t('Line width')}
                value={border.width}
                min={0.1}
                max={72}
                step={0.5}
                unit="pt"
                onChange={(width) => onChange({ border: { ...border, width } })}
              />
              <ColorRow
                label={t('Line color')}
                value={border.color}
                onChange={(color) => onChange({ border: { ...border, color } })}
              />
            </>
          ) : null}
          <SwitchRow
            label={t('Page numbers')}
            checked={settings.pageNumbers}
            onChange={(pageNumbers) => onChange({ pageNumbers })}
          />
          <ChoiceRow
            label={t('Where to cut')}
            value={settings.guides}
            options={GUIDES}
            onChange={(guides) => onChange({ guides })}
          />
        </Rows>
      </Section>
      {settings.layout === 'tiles' ? null : (
        <>
          <CaptionPart
            caption={settings.caption}
            onChange={(caption) => onChange({ caption })}
          />
          <Section title={t('On every page')}>
            <TokenField
              label={t('Words on every page')}
              value={plate?.text ?? ''}
              onChange={(text) =>
                onChange({
                  plate: {
                    size: 12,
                    color: '#333333',
                    anchor: 'bottom',
                    ...plate,
                    text,
                  },
                })
              }
            />
            {plate?.text ? (
              <Rows>
                <NumberRow
                  label={t('Letters')}
                  value={plate.size}
                  min={1}
                  max={400}
                  unit="pt"
                  onChange={(size) => onChange({ plate: { ...plate, size } })}
                />
                <ColorRow
                  label={t('Color')}
                  value={plate.color}
                  onChange={(color) => onChange({ plate: { ...plate, color } })}
                />
                <Row label={t('Position')}>
                  <AnchorGrid
                    value={plate.anchor}
                    onChange={(anchor) =>
                      onChange({ plate: { ...plate, anchor } })
                    }
                  />
                </Row>
              </Rows>
            ) : null}
          </Section>
        </>
      )}
      <Section title={t('For paper')}>
        <Rows>
          <ChoiceRow
            label={t('Sharpen for')}
            value={sharpen.for}
            options={PAPER_SHARPEN}
            onChange={(next) =>
              onChange({ sharpen: { ...sharpen, for: next } })
            }
          />
          {sharpen.for === 'none' ? null : (
            <ChoiceRow
              label={t('Amount')}
              value={sharpen.amount}
              options={AMOUNTS}
              onChange={(amount) =>
                onChange({ sharpen: { ...sharpen, amount } })
              }
            />
          )}
          <SliderRow
            label={t('Brightness')}
            value={adjust.brightness}
            min={-100}
            onChange={(brightness) =>
              onChange({ adjust: { ...adjust, brightness } })
            }
          />
          <SliderRow
            label={t('Contrast')}
            value={adjust.contrast}
            min={-100}
            onChange={(contrast) =>
              onChange({ adjust: { ...adjust, contrast } })
            }
          />
        </Rows>
      </Section>
      <FileRows settings={settings} onChange={onChange} />
    </>
  );
}

/** The file pages go in: a PDF or JPEGs, how fine. */
function FileRows<
  Settings extends { format: 'pdf' | 'jpeg'; ppi: number; quality: number },
>({ settings, onChange, children }: Part<Settings> & { children?: ReactNode }) {
  const t = useT();
  const change = onChange as Change<{
    format: 'pdf' | 'jpeg';
    ppi: number;
    quality: number;
  }>;
  return (
    <Section title={t('File')}>
      <Rows>
        <ChoiceRow
          label={t('Format')}
          value={settings.format}
          options={FORMATS}
          onChange={(format) => change({ format })}
        />
        {children}
        <NumberRow
          label={t('Resolution')}
          value={settings.ppi}
          min={36}
          max={1200}
          unit="ppi"
          onChange={(ppi) => change({ ppi: Math.round(ppi) })}
        />
        <SliderRow
          label={t(QUALITY)}
          value={settings.quality}
          onChange={(quality) => change({ quality })}
        />
      </Rows>
    </Section>
  );
}

const BOOK_NAMES: Record<keyof typeof BOOK_SIZES, string> = {
  'small-square': msg('7 × 7 in'),
  'standard-portrait': msg('8 × 10 in'),
  'standard-landscape': msg('10 × 8 in'),
  'large-landscape': msg('13 × 11 in'),
  'large-square': msg('12 × 12 in'),
};

const LAYOUT_NAMES: Record<string, string> = {
  full: msg('To the edges'),
  spread: msg('Across two'),
  one: msg('One'),
  'two-across': msg('Two in a row'),
  'two-down': msg('Two, stacked'),
  three: msg('Three'),
  four: msg('Four'),
  six: msg('Six'),
};

const ALIGNS = [
  { value: 'left', label: msg('Left') },
  { value: 'center', label: msg('Center') },
  { value: 'right', label: msg('Right') },
] as const;

const PLACES = [
  { value: 'top', label: msg('Top') },
  { value: 'middle', label: msg('Middle') },
  { value: 'bottom', label: msg('Bottom') },
] as const;

const NONE = '';

/** A photo behind them all, of those there are. */
function BackdropPart({
  backdrop,
  photos,
  opacity,
  onChange,
}: {
  backdrop: { photo: string; opacity: number } | null;
  photos: readonly PrintPhoto[];
  /** How much of it shows to begin with. */
  opacity: number;
  onChange: (backdrop: { photo: string; opacity: number } | null) => void;
}) {
  const t = useT();
  const isThere = photos.some(({ id }) => id === backdrop?.photo);
  return (
    <>
      <SwitchRow
        label={t('A photo behind')}
        checked={isThere}
        onChange={(on) =>
          onChange(on && photos[0] ? { photo: photos[0].id, opacity } : null)
        }
      />
      {backdrop && isThere ? (
        <>
          <ChoiceRow
            label={t('Which')}
            value={backdrop.photo}
            options={photos.map(({ id, facts }) => ({
              value: id,
              label: facts.name,
            }))}
            onChange={(photo) => onChange({ ...backdrop, photo })}
          />
          <SliderRow
            label={t('Opacity')}
            value={backdrop.opacity}
            unit="%"
            onChange={(next) => onChange({ ...backdrop, opacity: next })}
          />
        </>
      ) : null}
    </>
  );
}

export function BookForm({
  settings,
  onChange,
  photos,
  page,
}: Part<BookSettings> & {
  photos: readonly PrintPhoto[];
  /** The page looked at: which opening it is of (null: the cover), and its number after the cover. */
  page: { opening: number | null; number: number };
}) {
  const t = useT();
  const { size, cover } = settings;
  const isOwn = typeof size !== 'string';
  const unit = isOwn ? size.unit : 'in';
  const length = (
    key: 'margin' | 'binding' | 'bleed' | 'safe',
    label: string,
  ) => (
    <LengthRow
      label={label}
      value={settings[key]}
      unit={unit}
      most={3}
      onChange={(next) => onChange({ [key]: next })}
    />
  );
  const { opening, number } = page;
  const words = settings.texts.find((text) => text.page === number);
  const say = (change: Partial<BookText>) => {
    const next: BookText = {
      page: number,
      text: '',
      position: 'bottom',
      align: 'center',
      size: 14,
      color: number ? '#222222' : '#ffffff',
      ...words,
      ...change,
    };
    onChange({
      texts: [
        ...settings.texts.filter((text) => text !== words),
        ...(next.text ? [next] : []),
      ],
    });
  };
  return (
    <>
      <Section title={number ? t('Page {number}', { number }) : t('The cover')}>
        <Rows>
          {opening === null ? null : (
            <ChoiceRow
              label={t('Its photos')}
              value={settings.chosen[opening] ?? NONE}
              options={[
                { value: NONE, label: msg('As the rest') },
                ...BOOK_LAYOUTS.map(({ name }) => ({
                  value: name,
                  label: LAYOUT_NAMES[name],
                })),
              ]}
              onChange={(name) => {
                const { [opening]: _, ...rest } = settings.chosen;
                onChange({
                  chosen: name === NONE ? rest : { ...rest, [opening]: name },
                });
              }}
            />
          )}
          <Textarea
            aria-label={t('Words on this page')}
            placeholder={t('Words on this page')}
            value={words?.text ?? ''}
            onChange={(event) => say({ text: event.target.value })}
            className="min-h-14 text-(length:--text-ui)"
          />
          {words ? (
            <>
              <ChoiceRow
                label={t('Place')}
                value={words.position}
                options={PLACES}
                onChange={(position) => say({ position })}
              />
              <ChoiceRow
                label={t('Align')}
                value={words.align}
                options={ALIGNS}
                onChange={(align) => say({ align })}
              />
              <NumberRow
                label={t('Letters')}
                value={words.size}
                min={1}
                max={400}
                unit="pt"
                onChange={(next) => say({ size: next })}
              />
              <ColorRow
                label={t('Color')}
                value={words.color}
                onChange={(color) => say({ color })}
              />
            </>
          ) : null}
        </Rows>
      </Section>
      <Section title={t('Book')}>
        <Rows>
          <ChoiceRow
            label={t('Size')}
            value={isOwn ? OWN : size}
            options={[
              ...(Object.keys(BOOK_SIZES) as (keyof typeof BOOK_SIZES)[]).map(
                (name) => ({ value: name, label: BOOK_NAMES[name] }),
              ),
              { value: OWN, label: msg('My own') },
            ]}
            onChange={(name) =>
              onChange({
                size:
                  name === OWN
                    ? isOwn
                      ? size
                      : { ...BOOK_SIZES[size], unit: 'in' }
                    : name,
              })
            }
          />
          {isOwn ? (
            <OwnSize
              page={size}
              onChange={(next) => onChange({ size: next })}
            />
          ) : null}
          {length('margin', t('Margins'))}
          {length('binding', t('More where bound'))}
          {length('bleed', t('Bleed, cut off'))}
          {length('safe', t('Words this far in'))}
        </Rows>
      </Section>
      <Section title={t('Cover')}>
        <Rows>
          <SwitchRow
            label={t('Begin with a cover')}
            checked={!!cover}
            onChange={(on) =>
              onChange({
                cover: on
                  ? { title: '', color: '#ffffff', at: 0.62, align: 'center' }
                  : null,
              })
            }
          />
          {cover ? (
            <>
              <TextRow
                label={t('Its title')}
                value={cover.title}
                onChange={(title) => onChange({ cover: { ...cover, title } })}
              />
              <SliderRow
                label={t('Height')}
                value={Math.round((1 - cover.at) * 100)}
                min={0}
                unit="%"
                onChange={(next) =>
                  onChange({ cover: { ...cover, at: 1 - next / 100 } })
                }
              />
              <ChoiceRow
                label={t('Align')}
                value={cover.align}
                options={ALIGNS}
                onChange={(align) => onChange({ cover: { ...cover, align } })}
              />
              <ColorRow
                label={t('Color')}
                value={cover.color}
                onChange={(color) => onChange({ cover: { ...cover, color } })}
              />
            </>
          ) : null}
        </Rows>
      </Section>
      <Section title={t('Every page')}>
        <Rows>
          <ChoiceRow
            label={t('Each photo')}
            value={settings.fit}
            options={FITS}
            onChange={(fit) => onChange({ fit })}
          />
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
          <BackdropPart
            backdrop={settings.backdrop}
            photos={photos}
            opacity={20}
            onChange={(backdrop) => onChange({ backdrop })}
          />
          <SwitchRow
            label={t('Page numbers')}
            checked={settings.pageNumbers}
            onChange={(pageNumbers) => onChange({ pageNumbers })}
          />
        </Rows>
      </Section>
      <CaptionPart
        caption={settings.caption}
        onChange={(caption) => onChange({ caption })}
      />
      <FileRows settings={settings} onChange={onChange}>
        {cover && settings.format === 'pdf' ? (
          <SwitchRow
            label={t('Cover in its own file')}
            checked={settings.coverApart}
            onChange={(coverApart) => onChange({ coverApart })}
          />
        ) : null}
      </FileRows>
    </>
  );
}

const FRAMES = {
  '1920x1080': msg('Wide, 1080p'),
  '3840x2160': msg('Wide, 4K'),
  '1080x1080': msg('Square'),
  '1080x1350': msg('Upright, 4:5'),
  '1080x1920': msg('Upright, 9:16'),
} as const;

const SLIDE_FORMATS = [
  { value: 'video', label: msg('Video') },
  { value: 'pdf', label: 'PDF' },
] as const;

export type Music = { file: File; url: string; seconds: number };

export function SlideshowForm({
  settings,
  onChange,
  photos,
  music,
  onPickMusic,
  onNoMusic,
}: Part<SlideshowSettings> & {
  photos: readonly PrintPhoto[];
  music: Music | null;
  onPickMusic: () => void;
  onNoMusic: () => void;
}) {
  const t = useT();
  const { size, margins, border, texts } = settings;
  const frame = `${size.width}x${size.height}`;
  const side = Math.max(...Object.values(margins));
  const setText = (index: number, change: Partial<SlideText>) =>
    onChange({
      texts: texts.map((text, i) =>
        i === index ? { ...text, ...change } : text,
      ),
    });
  const titled = (
    key: 'intro' | 'ending',
    label: string,
    words: string,
    slide: TitleSlide | null,
  ) => (
    <>
      <SwitchRow
        label={label}
        checked={!!slide}
        onChange={(on) =>
          onChange({
            [key]: on
              ? { color: '#000000', text: '', textColor: '#ffffff' }
              : null,
          })
        }
      />
      {slide ? (
        <>
          <TextRow
            label={words}
            value={slide.text}
            onChange={(text) => onChange({ [key]: { ...slide, text } })}
          />
          <ColorRow
            label={t('Background')}
            value={slide.color}
            onChange={(color) => onChange({ [key]: { ...slide, color } })}
          />
          <ColorRow
            label={t('Letters')}
            value={slide.textColor}
            onChange={(textColor) =>
              onChange({ [key]: { ...slide, textColor } })
            }
          />
        </>
      ) : null}
    </>
  );
  return (
    <>
      <Section title={t('Time')}>
        <Rows>
          <NumberRow
            label={t('Each photo')}
            value={settings.slide}
            min={0.1}
            max={600}
            step={0.5}
            unit="s"
            onChange={(slide) => onChange({ slide })}
          />
          <NumberRow
            label={t('Into the next')}
            value={settings.fade}
            min={0}
            max={10}
            step={0.25}
            unit="s"
            onChange={(fade) => onChange({ fade })}
          />
        </Rows>
      </Section>
      <Section title={t('Music')}>
        {music ? (
          <Rows>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-(length:--text-ui) [overflow-wrap:anywhere]">
                {music.file.name}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('No music')}
                onClick={onNoMusic}
                className="shrink-0 pointer-coarse:size-11"
              >
                <XIcon />
              </Button>
            </div>
            <SliderRow
              label={t('Loudness')}
              value={settings.musicVolume}
              min={0}
              unit="%"
              onChange={(musicVolume) => onChange({ musicVolume })}
            />
            <SwitchRow
              label={t('As long as the music')}
              checked={settings.fitToMusic}
              onChange={(fitToMusic) => onChange({ fitToMusic })}
            />
          </Rows>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPickMusic}
            className="self-start pointer-coarse:h-11"
          >
            <MusicIcon />
            {t('Pick music…')}
          </Button>
        )}
      </Section>
      <Section title={t('Frame')}>
        <Rows>
          <ChoiceRow
            label={t('Size')}
            value={frame}
            options={[
              ...Object.entries(FRAMES).map(([value, label]) => ({
                value,
                label,
              })),
              ...(frame in FRAMES
                ? []
                : [{ value: frame, label: frame.replace('x', ' × ') }]),
            ]}
            onChange={(next) => {
              const [width, height] = next.split('x').map(Number);
              onChange({ size: { width, height } });
            }}
          />
          <ChoiceRow
            label={t('Each photo')}
            value={settings.fit}
            options={FITS}
            onChange={(fit) => onChange({ fit })}
          />
          <SliderRow
            label={t('Margins')}
            value={side}
            min={0}
            max={40}
            unit="%"
            onChange={(all) =>
              onChange({
                margins: { top: all, right: all, bottom: all, left: all },
              })
            }
          />
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
          <BackdropPart
            backdrop={settings.backdrop}
            photos={photos}
            opacity={30}
            onChange={(backdrop) => onChange({ backdrop })}
          />
          <SwitchRow
            label={t('Line round photos')}
            checked={!!border}
            onChange={(on) =>
              onChange({
                border: on ? { width: 0.3, color: '#ffffff' } : null,
              })
            }
          />
          {border ? (
            <>
              <NumberRow
                label={t('Line width')}
                value={border.width}
                min={0.05}
                max={10}
                step={0.1}
                unit="%"
                onChange={(width) => onChange({ border: { ...border, width } })}
              />
              <ColorRow
                label={t('Line color')}
                value={border.color}
                onChange={(color) => onChange({ border: { ...border, color } })}
              />
            </>
          ) : null}
        </Rows>
      </Section>
      <Section title={t('Words')}>
        {texts.map((text, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: words are their place in the list
          <div key={index} className="flex flex-col gap-1">
            <TokenField
              label={t('Words on each photo')}
              value={text.text}
              onChange={(next) => setText(index, { text: next })}
            />
            <SliderRow
              label={t('Letters')}
              value={text.size}
              max={20}
              unit="%"
              onChange={(next) => setText(index, { size: next })}
            />
            <ColorRow
              label={t('Color')}
              value={text.color}
              onChange={(color) => setText(index, { color })}
            />
            <Row label={t('Position')}>
              <AnchorGrid
                value={text.anchor}
                onChange={(anchor) => setText(index, { anchor })}
              />
            </Row>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange({ texts: texts.toSpliced(index, 1) })}
              className="self-start pointer-coarse:h-11"
            >
              {t('Remove these words')}
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onChange({
              texts: [
                ...texts,
                { text: '{name}', size: 3, color: '#ffffff', anchor: 'bottom' },
              ],
            })
          }
          className="self-start pointer-coarse:h-11"
        >
          <PlusIcon />
          {t('Words on each photo')}
        </Button>
        <Rows>
          {titled(
            'intro',
            t('A title first'),
            t('The title first'),
            settings.intro,
          )}
          {titled(
            'ending',
            t('A title last'),
            t('The title last'),
            settings.ending,
          )}
        </Rows>
      </Section>
      <Section title={t('File')}>
        <Rows>
          <ChoiceRow
            label={t('Format')}
            value={settings.format}
            options={SLIDE_FORMATS}
            onChange={(format) => onChange({ format })}
          />
          {settings.format === 'video' ? (
            <ChoiceRow
              label={t('Frames a second')}
              value={String(settings.fps)}
              options={[...new Set([24, 30, 60, settings.fps])].map((fps) => ({
                value: String(fps),
                label: String(fps),
              }))}
              onChange={(fps) => onChange({ fps: Number(fps) })}
            />
          ) : null}
          <SliderRow
            label={t(QUALITY)}
            value={settings.quality}
            onChange={(quality) => onChange({ quality })}
          />
        </Rows>
      </Section>
    </>
  );
}

const GRIDS = [
  { value: 'square', label: msg('Squares') },
  { value: 'aspect', label: msg('As they are') },
] as const;

const FACES = [
  { value: 'sans', label: msg('Sans serif') },
  { value: 'serif', label: msg('Serif') },
] as const;

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'ko', label: '한국어' },
] as const;

export function GalleryForm({ settings, onChange }: Part<WebGallerySettings>) {
  const t = useT();
  return (
    <>
      <Section title={t('Words')}>
        <Rows>
          <TextRow
            label={t('Its title')}
            value={settings.title}
            onChange={(title) => onChange({ title })}
          />
          <TextRow
            label={t('What it is about')}
            value={settings.description}
            onChange={(description) => onChange({ description })}
          />
          <ChoiceRow
            label={t('Its language')}
            value={settings.language}
            options={LANGUAGES}
            onChange={(language) => onChange({ language })}
          />
        </Rows>
      </Section>
      <Section title={t('Under each photo')}>
        <TokenField
          label={t('Words under each photo')}
          value={settings.caption}
          onChange={(caption) => onChange({ caption })}
        />
        <SwitchRow
          label={t('A link to save it')}
          checked={settings.download}
          onChange={(download) => onChange({ download })}
        />
      </Section>
      <Section title={t('Look')}>
        <Rows>
          <ChoiceRow
            label={t('Thumbnails')}
            value={settings.grid}
            options={GRIDS}
            onChange={(grid) => onChange({ grid })}
          />
          <NumberRow
            label={t('Columns')}
            value={settings.columns}
            min={1}
            max={12}
            onChange={(columns) => onChange({ columns: Math.round(columns) })}
          />
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
          <ColorRow
            label={t('Letters')}
            value={settings.text}
            onChange={(text) => onChange({ text })}
          />
          <ChoiceRow
            label={t('Typeface')}
            value={settings.font}
            options={FACES}
            onChange={(font) => onChange({ font })}
          />
        </Rows>
      </Section>
      <Section title={t('Photos')}>
        <Rows>
          <NumberRow
            label={t('Long side')}
            value={settings.large}
            min={16}
            max={20_000}
            unit="px"
            onChange={(large) => onChange({ large: Math.round(large) })}
          />
          <NumberRow
            label={t('Thumbnail’s')}
            value={settings.thumb}
            min={16}
            max={4000}
            unit="px"
            onChange={(thumb) => onChange({ thumb: Math.round(thumb) })}
          />
          <SliderRow
            label={t(QUALITY)}
            value={settings.quality}
            onChange={(quality) => onChange({ quality })}
          />
        </Rows>
      </Section>
    </>
  );
}

export const PICTURE_FORMATS = [
  { value: 'jpeg', label: 'JPEG' },
  { value: 'png', label: 'PNG' },
] as const;

export function BeforeAfterForm({
  settings,
  onChange,
}: Part<BeforeAfterSettings>) {
  const t = useT();
  const { labels, layout } = settings;
  const label = (change: Partial<NonNullable<typeof labels>>) =>
    labels && onChange({ labels: { ...labels, ...change } });
  return (
    <>
      <Section title={t('The two')}>
        <Rows>
          {layout === 'split' ? (
            <SliderRow
              label={t('Where parted')}
              value={settings.at}
              min={0}
              unit="%"
              onChange={(at) => onChange({ at })}
            />
          ) : null}
          <SliderRow
            label={layout === 'split' ? t('Line') : t('Between')}
            value={settings.gap}
            min={0}
            max={20}
            unit="%"
            onChange={(gap) => onChange({ gap })}
          />
          <SliderRow
            label={t('Margins')}
            value={settings.margin}
            min={0}
            max={20}
            unit="%"
            onChange={(margin) => onChange({ margin })}
          />
          <ColorRow
            label={t('Background')}
            value={settings.background}
            onChange={(background) => onChange({ background })}
          />
        </Rows>
      </Section>
      <Section title={t('Words')}>
        <Rows>
          <SwitchRow
            label={t('A word on each')}
            checked={!!labels}
            onChange={(on) =>
              onChange({
                labels: on
                  ? {
                      before: t('Before'),
                      after: t('After'),
                      size: 4,
                      color: '#ffffff',
                    }
                  : null,
              })
            }
          />
          {labels ? (
            <>
              <TextRow
                label={t('On the one before')}
                value={labels.before}
                onChange={(before) => label({ before })}
              />
              <TextRow
                label={t('On the one after')}
                value={labels.after}
                onChange={(after) => label({ after })}
              />
              <SliderRow
                label={t('Letters')}
                value={labels.size}
                max={20}
                unit="%"
                onChange={(size) => label({ size })}
              />
              <ColorRow
                label={t('Color')}
                value={labels.color}
                onChange={(color) => label({ color })}
              />
            </>
          ) : null}
        </Rows>
      </Section>
      <Section title={t('File')}>
        <Rows>
          <SwitchRow
            label={t('Make it smaller')}
            checked={settings.long > 0}
            onChange={(on) => onChange({ long: on ? 2048 : 0 })}
          />
          {settings.long > 0 ? (
            <NumberRow
              label={t('Long side')}
              value={settings.long}
              min={16}
              max={100_000}
              unit="px"
              onChange={(long) => onChange({ long: Math.round(long) })}
            />
          ) : null}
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
