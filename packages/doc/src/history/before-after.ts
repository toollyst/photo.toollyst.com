import type { Size } from '@photo/engine';

import type { ExportStep, SharpenAmount } from '../files/export-settings';
import {
  placementOf,
  rectangle,
  type TypeStyle,
  typeStyleOf,
  wholeBox,
  words,
} from '../files/print';

/*
 * A photo before and after its edits in one picture: beside each other,
 * one over the other, or one picture parted by a line, with a word on
 * each. Pure, as Print's pages: the picture comes out as the engine's
 * layers on a blank one of its size, which the editor draws and writes.
 */

export type BeforeAfterSettings = {
  /** `side`: beside each other; `stack`: one over the other; `split`: one picture, its left before, its right after. */
  layout: 'side' | 'stack' | 'split';
  /** Between the two, or the line that parts them: % of a picture's shorter side. */
  gap: number;
  /** Round both: % of a picture's shorter side. */
  margin: number;
  background: string;
  /** Where the line is in `split`, % from the left. */
  at: number;
  /** The words on them; null: none. `size`: % of a picture's shorter side. */
  labels:
    | (TypeStyle & {
        before: string;
        after: string;
        size: number;
        color: string;
      })
    | null;
  /** The long side of the whole, in pixels; 0: the photo as large as it is. */
  long: number;
  sharpen: { for: 'none' | 'screen'; amount: SharpenAmount };
  format: 'jpeg' | 'png';
  /** 1–100. */
  quality: number;
};

export const DEFAULT_BEFORE_AFTER: BeforeAfterSettings = {
  layout: 'side',
  gap: 1.5,
  margin: 0,
  background: '#ffffff',
  at: 50,
  labels: { before: 'Before', after: 'After', size: 4, color: '#ffffff' },
  long: 0,
  sharpen: { for: 'none', amount: 'standard' },
  format: 'jpeg',
  quality: 90,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const color = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

/** Settings as given made whole on top of `base`: unknown values fall back, numbers are kept in range. */
export function normalizeBeforeAfter(
  value: unknown,
  base: BeforeAfterSettings = DEFAULT_BEFORE_AFTER,
): BeforeAfterSettings {
  const given = isObject(value) ? value : {};
  const sharpen = isObject(given.sharpen) ? given.sharpen : {};
  const from = base.labels ?? DEFAULT_BEFORE_AFTER.labels;
  const labels = given.labels;
  return {
    layout: oneOf(
      ['side', 'stack', 'split'] as const,
      given.layout,
      base.layout,
    ),
    gap: num(given.gap, base.gap, 0, 50),
    margin: num(given.margin, base.margin, 0, 50),
    background: color(given.background, base.background),
    at: num(given.at, base.at, 0, 100),
    labels:
      labels === null || !from
        ? null
        : isObject(labels)
          ? {
              ...typeStyleOf(labels, from),
              before:
                typeof labels.before === 'string' ? labels.before : from.before,
              after:
                typeof labels.after === 'string' ? labels.after : from.after,
              size: num(labels.size, from.size, 0.5, 50),
              color: color(labels.color, from.color),
            }
          : base.labels,
    long: Math.round(num(given.long, base.long, 0, 1_000_000)),
    sharpen: {
      for: oneOf(['none', 'screen'] as const, sharpen.for, base.sharpen.for),
      amount: oneOf(
        ['low', 'standard', 'high'] as const,
        sharpen.amount,
        base.sharpen.amount,
      ),
    },
    format: oneOf(['jpeg', 'png'] as const, given.format, base.format),
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
  };
}

/** The one picture: its size, what is on it as layers, and how large each of the two is on it. */
export type BeforeAfterPage = Size & {
  background: string;
  steps: ExportStep[];
  /** Each picture as large as it is drawn. */
  each: Size;
};

/**
 * The picture of a photo `size` large, `before` and `after` the names its
 * two pictures go by. `most`: the longest side one may be (a canvas's, a
 * screen's): past it, it is smaller.
 */
export function beforeAfterPage(
  settings: BeforeAfterSettings,
  size: Size,
  { before, after }: { before: string; after: string },
  most: number,
): BeforeAfterPage {
  const { layout } = settings;
  const [across, down] =
    layout === 'side' ? [2, 1] : layout === 'stack' ? [1, 2] : [1, 1];
  const short = Math.min(size.width, size.height);
  const gap = layout === 'split' ? 0 : (settings.gap / 100) * short;
  const margin = (settings.margin / 100) * short;
  const whole = {
    width: across * size.width + (across - 1) * gap + 2 * margin,
    height: down * size.height + (down - 1) * gap + 2 * margin,
  };
  const long = Math.max(whole.width, whole.height);
  const scale = Math.min(
    1,
    most / long,
    settings.long ? settings.long / long : 1,
  );
  const page = {
    width: Math.max(1, Math.round(whole.width * scale)),
    height: Math.max(1, Math.round(whole.height * scale)),
  };
  const at = (column: number, row: number) =>
    wholeBox({
      x: (margin + column * (size.width + gap)) * scale,
      y: (margin + row * (size.height + gap)) * scale,
      width: size.width * scale,
      height: size.height * scale,
    });
  const first = at(0, 0);
  const second = at(across - 1, down - 1);
  const picture = (
    photo: string,
    box: typeof first,
    values: ExportStep['values'] = {},
  ): ExportStep => ({
    toolId: 'layer:image',
    values: {
      photos: [photo],
      placement: placementOf(box, page),
      fit: 'stretch',
      ...values,
    },
  });
  const parted = first.x + (settings.at / 100) * first.width;
  const steps: ExportStep[] = [
    picture(before, first),
    picture(
      after,
      second,
      layout === 'split'
        ? {
            // The after from the line on.
            mask: 'rect',
            maskArea: {
              x: parted / page.width,
              y: 0,
              width: 1 - parted / page.width,
              height: 1,
            },
            maskFeather: 0,
          }
        : {},
    ),
  ];
  const side = short * scale;
  if (layout === 'split') {
    const line = Math.max(1, Math.round((settings.gap / 100) * side * 0.25));
    if (settings.gap > 0) {
      steps.push(
        rectangle(
          wholeBox({
            x: parted - line / 2,
            y: first.y,
            width: line,
            height: first.height,
          }),
          page,
          settings.background,
        ),
      );
    }
  }
  const { labels } = settings;
  if (labels) {
    const points = (labels.size / 100) * side;
    const inset = points * 0.8;
    const put = (
      text: string,
      box: typeof first,
      align: 'left' | 'right',
    ): ExportStep[] =>
      text.trim()
        ? [
            words(
              text,
              {
                x: box.x + inset,
                y: box.y + box.height - inset - points * 1.4,
                width: Math.max(1, box.width - 2 * inset),
                height: points * 1.5,
              },
              // At 72 pixels an inch a point is a pixel.
              { ...page, ppi: 72 },
              { ...labels, size: points },
              align,
            ),
          ]
        : [];
    steps.push(
      ...put(labels.before, first, 'left'),
      ...put(labels.after, second, layout === 'split' ? 'right' : 'left'),
    );
  }
  return {
    ...page,
    background: settings.background,
    steps,
    each: { width: first.width, height: first.height },
  };
}
