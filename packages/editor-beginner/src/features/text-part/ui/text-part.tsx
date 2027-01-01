'use client';

import { type Step, setTextLook, TEXT_LOOKS, textLookOf } from '@photo/doc';
import {
  ColorControl,
  cn,
  FontPicker,
  layerFrame,
  msg,
  type Photo,
  pickedMix,
  SettingRows,
  takeTool,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import {
  type CharacterStyle,
  getLayerSpec,
  type PropSpec,
  type TextAlign,
} from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ArrowDownToLineIcon,
  ArrowRightToLineIcon,
  BoldIcon,
  CaseUpperIcon,
  ItalicIcon,
  LetterTextIcon,
  type LucideIcon,
  OmegaIcon,
  PilcrowIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  UnderlineIcon,
} from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { usePhotoPalette } from '../../../shared/lib/use/use-photo-palette';
import { windowLayout } from '../../../shared/model/column';
import {
  openLetters,
  showHidden,
  useLettersKept,
} from '../../../shared/model/letters-kept';
import { useTabs } from '../../../shared/model/tabs';
import {
  isBold,
  pickedOf,
  putFont,
  putLayer,
  putParagraph,
  putSize,
  putStyle,
  putWords,
  shownParagraph,
  shownSize,
  shownStyle,
} from '../../../shared/model/tools/letters';
import { ONE_LETTER } from '../../../shared/model/tools/one-letter';
import {
  focusTyping,
  useTyping,
  wordsOf,
} from '../../../shared/model/tools/typing';
import { BarChip, Swatch } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { LOOK_CLASS, LOOK_NAMES } from '../lib/looks';
import { eastAsianIn } from '../model/east-asian';
import { faceIn, useAxes, useFaces } from '../model/faces';
import { putMix } from '../model/mix';
import { Axes } from './axes';
import { EastAsian } from './east-asian';
import { Layout } from './layout';
import { LetterPicker } from './letter-picker';
import { LikeFonts } from './like-fonts';
import { Lists, saysWay } from './lists';
import { MixedFonts } from './mixed-fonts';
import { Styles } from './styles';
import { Tabs } from './tabs';
import { Tile } from './tile';
import { WordsMenu } from './words-menu';

const WORDS = getLayerSpec('text')?.props.text as PropSpec;
const COLOR = { label: msg('Color'), alpha: false };

const ALIGNS: readonly {
  align: TextAlign;
  name: string;
  down: string;
  icon: LucideIcon;
}[] = [
  { align: 'left', name: msg('Left'), down: msg('Top'), icon: AlignLeftIcon },
  {
    align: 'center',
    name: msg('Center'),
    down: msg('Middle'),
    icon: AlignCenterIcon,
  },
  {
    align: 'right',
    name: msg('Right'),
    down: msg('Bottom'),
    icon: AlignRightIcon,
  },
  {
    align: 'justify',
    name: msg('Justify'),
    down: msg('Justify'),
    icon: AlignJustifyIcon,
  },
];

/** Letters from half a percent of the photo's shorter side to three of its heights, evenly to the eye. */
const SIZES = [0.005, 3] as const;
const SPREAD = Math.log(SIZES[1] / SIZES[0]);
const rounded = (px: number) =>
  px < 100 ? Math.round(px * 10) / 10 : Math.round(px);

/** A field, a list that is open: the keyboard is there, not in the text. */
const KEEPS_KEYS = 'input:not([type="range"]), textarea, [aria-haspopup]';

/**
 * What a text shows first: its font, how big and how its letters are set,
 * its color, how its lines run, and its look. While it is typed in, all of
 * it is about the letters picked, and says so when they are set in several
 * ways.
 */
function TextPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const colors = usePhotoPalette(photo);
  const typing = useTyping(photo.id);
  const here = typing?.stepId === step.id ? typing : null;
  const look = textLookOf(photo, step.id);
  const shown = <K extends keyof CharacterStyle>(key: K) =>
    shownStyle(step, here, key);
  const put = (style: Parameters<typeof putStyle>[2], dragged = false) =>
    putStyle(photo.id, step.id, style, dragged);
  const font = shown('font');
  const weight = shown('weight');
  const color = shown('color');
  const spacing = shown('letterSpacing');
  const faces = useFaces(String(font.value));
  const face = faceIn(faces, String(font.value), Number(weight.value));
  const axes = useAxes(String(font.value));
  const vertical = step.values.orientation === 'vertical';
  const align = shownParagraph(step, here, 'align');
  const tabs = useTabs((s) => s.on);
  const { open: glyphs, hidden } = useLettersKept();
  const ruler = tabs || wordsOf(step).includes('\t');
  const frame = layerFrame(photo);
  const short = Math.min(frame.width, frame.height);
  const { px } = shownSize(photo, step, here);
  const words = Array.from(wordsOf(step));
  const picked = here ? here.end - here.start : 0;
  const all = !pickedOf(step, here);
  const lineHeight = Number(step.values.lineHeight ?? 1.2);
  const toggle = (
    key: 'italic' | 'underline' | 'strikethrough' | 'uppercase',
    name: string,
    Icon: LucideIcon,
  ) => {
    const { value, mixed } = shown(key);
    const on = value === true && !mixed;
    return (
      <Tile
        label={name}
        pressed={on}
        icon={<Icon />}
        onClick={() => put({ [key]: !on })}
      />
    );
  };
  const script = shown('script');
  const raised = (
    which: 'superscript' | 'subscript',
    name: string,
    Icon: LucideIcon,
  ) => {
    const on = script.value === which && !script.mixed;
    return (
      <Tile
        label={name}
        pressed={on}
        icon={<Icon />}
        onClick={() => put({ script: on ? null : which })}
      />
    );
  };
  const bold = isBold(step, here);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: gives the keyboard back to the text
    <div
      className="grid grid-cols-1 gap-3"
      data-text-part
      // A number typed in, or left, gives the keyboard back.
      onKeyDown={(event) => {
        const { key, target } = event;
        if (!here || !(target instanceof HTMLInputElement)) return;
        if (target.type === 'range' || event.nativeEvent.isComposing) return;
        if (key !== 'Enter' && key !== 'Escape') return;
        if (key === 'Escape') event.stopPropagation();
        focusTyping();
      }}
      // Set beside the photo, the text is typed in on it still.
      onClick={({ target, currentTarget }) => {
        if (
          here &&
          // A phone's keyboard would come up over the values.
          windowLayout() !== 'phone' &&
          target instanceof Element &&
          // Not what a list that opened from here shows.
          currentTarget.contains(target) &&
          !target.closest(KEEPS_KEYS)
        ) {
          focusTyping();
        }
      }}
    >
      {here ? (
        <p
          role="status"
          data-letters-of
          className="m-0 text-xs text-muted-foreground"
        >
          {all
            ? t('For all of the text')
            : picked === 0
              ? t('For what you type next')
              : picked === 1
                ? t('For the letter picked')
                : t('For the {count} letters picked', { count: picked })}
        </p>
      ) : (
        <SettingRows inset>
          <ValueRow
            id={`own-${step.id}-text`}
            field="text"
            spec={WORDS}
            value={wordsOf(step)}
            onChange={(value) => putWords(photo.id, step.id, String(value))}
            onReset={() => putWords(photo.id, step.id, String(WORDS.default))}
          />
        </SettingRows>
      )}
      <Styles photo={photo} step={step} typing={here} />
      <LikeFonts photo={photo} step={step} />
      <div data-text-font className="grid grid-cols-1 gap-1.5">
        <FontPicker
          label={t('Font')}
          value={String(font.value)}
          mixed={font.mixed}
          sample={words
            .slice(
              here && picked ? here.start : 0,
              here && picked ? here.end : undefined,
            )
            .join('')}
          mixes
          onChange={(value) => {
            const mixed = pickedMix(value);
            if (mixed) void putMix(photo.id, step, mixed);
            else {
              void putFont(photo.id, step.id, {
                font: value,
                variations: null,
              });
            }
          }}
          onOpenChange={(open) => {
            if (!open && here) focusTyping();
          }}
        />
        {faces.length > 1 ? (
          <Select
            value={weight.mixed ? '' : (face?.id ?? '')}
            onValueChange={(id) => {
              const found = faces.find((each) => each.id === id);
              if (found) void putFont(photo.id, step.id, found.style);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={t('Weight')}
              className="w-full pointer-coarse:h-11!"
            >
              <SelectValue>
                {() =>
                  weight.mixed || !face
                    ? t('Several')
                    : face.own
                      ? face.name
                      : t(face.name)
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {faces.map((each) => (
                <SelectItem key={each.id} value={each.id}>
                  {each.own ? each.name : t(each.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {axes ? (
          <Axes photoId={photo.id} step={step} typing={here} font={axes} />
        ) : null}
        <MixedFonts photoId={photo.id} step={step} typing={here} />
      </div>
      <div
        role="toolbar"
        aria-label={t('Letters')}
        className="flex flex-wrap gap-0.5"
      >
        <Tile
          label={t('Bold')}
          pressed={bold}
          icon={<BoldIcon />}
          onClick={() =>
            void putFont(photo.id, step.id, { weight: bold ? 400 : 700 })
          }
        />
        {toggle('italic', t('Italic'), ItalicIcon)}
        {toggle('underline', t('Underline'), UnderlineIcon)}
        {toggle('strikethrough', t('Strikethrough'), StrikethroughIcon)}
        {toggle('uppercase', t('All caps'), CaseUpperIcon)}
        {raised('superscript', t('Superscript'), SuperscriptIcon)}
        {raised('subscript', t('Subscript'), SubscriptIcon)}
      </div>
      <div className="grid grid-cols-1">
        {px > 0 ? (
          <ValueLine
            id="letters-size"
            name={t('Size')}
            value={rounded(px)}
            unit="px"
            least={0.1}
            most={100_000}
            toSlider={(value) =>
              Math.log(Math.max(value, 0.01) / short / SIZES[0]) / SPREAD
            }
            fromSlider={(place) =>
              rounded(short * SIZES[0] * Math.exp(place * SPREAD))
            }
            onChange={(value) => putSize(photo.id, step.id, value)}
          />
        ) : null}
        <ValueLine
          id="letters-spacing"
          name={t('Letter spacing')}
          value={Number(spacing.value)}
          unit="%"
          least={-100}
          most={1000}
          both
          toSlider={(value) => value / 50}
          fromSlider={(place) => Math.round(place * 50)}
          onChange={(value) => put({ letterSpacing: value }, true)}
        />
        {words.includes('\n') || step.values.fit === 'wrap' ? (
          <ValueLine
            id="letters-lines"
            name={t('Line spacing')}
            value={Math.round(lineHeight * 100)}
            unit="%"
            least={70}
            most={300}
            toSlider={(value) => (value - 70) / 230}
            fromSlider={(place) => Math.round(70 + place * 230)}
            onChange={(value) =>
              putLayer(photo.id, step.id, { lineHeight: value / 100 }, true)
            }
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-y-1.5">
        {colors.map((each) => (
          <Swatch
            key={each}
            paint={each}
            label={t('Color {color}', { color: each })}
            selected={
              !color.mixed && String(color.value).toLowerCase() === each
            }
            onClick={() => put({ color: each })}
          />
        ))}
      </div>
      <ColorControl
        id="letters-color"
        spec={COLOR}
        value={String(color.value)}
        onChange={(value) => put({ color: value }, true)}
      />
      <div className="flex flex-wrap items-center gap-0.5">
        <div
          role="toolbar"
          aria-label={t('Align', undefined, 'text')}
          className="flex gap-0.5"
        >
          {ALIGNS.map(({ align: each, name, down, icon: Icon }) => (
            <Tile
              key={each}
              label={t(vertical ? down : name)}
              pressed={!align.mixed && align.value === each}
              icon={<Icon className={vertical ? 'rotate-90' : undefined} />}
              onClick={() => putParagraph(photo.id, step.id, 'align', each)}
            />
          ))}
        </div>
        <WordsMenu photo={photo} step={step} typing={here} />
        <Tile
          label={t('Letters of the font')}
          pressed={glyphs}
          icon={<OmegaIcon />}
          onClick={() => openLetters(!glyphs)}
        />
        {here ? (
          <Tile
            label={t('Show spaces and breaks')}
            pressed={hidden}
            icon={<PilcrowIcon />}
            onClick={() => showHidden(!hidden)}
          />
        ) : null}
        {here ? (
          <Tile
            data-text-tabs
            label={t('Tab ruler')}
            pressed={ruler}
            icon={<ArrowRightToLineIcon />}
            onClick={() => useTabs.setState({ on: !tabs, picked: null })}
          />
        ) : (
          <Tile
            label={t('Move letters one by one')}
            icon={<LetterTextIcon />}
            onClick={() => takeTool(photo.id, ONE_LETTER)}
          />
        )}
        <Tile
          label={t('Vertical type')}
          pressed={vertical}
          icon={<ArrowDownToLineIcon />}
          onClick={() =>
            putLayer(photo.id, step.id, {
              orientation: vertical ? 'horizontal' : 'vertical',
              // Years and prices stand in their column, as in print.
              ...(!vertical && !Number(step.values.acrossDigits ?? 0)
                ? { acrossDigits: 2 }
                : {}),
            })
          }
        />
      </div>
      {glyphs ? <LetterPicker photo={photo} step={step} typing={here} /> : null}
      <Lists photo={photo} step={step} typing={here} />
      {here && ruler ? <Tabs photo={photo} step={step} typing={here} /> : null}
      <Layout photo={photo} step={step} />
      <EastAsian photo={photo} step={step} typing={here} />
      <div className="grid grid-cols-4 gap-1">
        {TEXT_LOOKS.map((each) => (
          <BarChip
            key={each}
            pressed={look === each}
            onClick={() =>
              usePhotoStore
                .getState()
                .edit(photo.id, (now) => setTextLook(now, step.id, each))
            }
            className="h-[54px] min-w-0 flex-col gap-1 px-0"
          >
            <span
              aria-hidden="true"
              className={cn('leading-none font-semibold', LOOK_CLASS[each])}
            >
              Aa
            </span>
            <span className="text-2xs">{t(LOOK_NAMES[each])}</span>
          </BarChip>
        ))}
      </div>
    </div>
  );
}

/** What it shows of every text. */
const SHOWN = [
  'text',
  'font',
  'mix',
  'weight',
  'size',
  'color',
  'align',
  'italic',
  'uppercase',
  'letterSpacing',
  'lineHeight',
  'orientation',
  'variations',
  'tabStops',
  'pathStart',
  'pathEffect',
  'pathFlip',
  'baselineShift',
  'areaColumns',
  'areaAlign',
  'areaGutter',
  'kashida',
];

export const textPart: OwnPart = {
  id: 'text',
  when: (step) => step.toolId === 'layer:text',
  Part: TextPart,
  omit: (step) => [
    ...SHOWN,
    ...eastAsianIn(step),
    ...(saysWay(step) ? ['direction'] : []),
  ],
  controls: {
    size: 'letters-size',
    letterSpacing: 'letters-spacing',
    lineHeight: 'letters-lines',
    latinGap: 'text-latin-gap',
    color: 'letters-color',
  },
};
