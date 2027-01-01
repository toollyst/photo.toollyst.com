import type { ExportSettings } from '@photo/doc';

import type { Translate } from '../../../shared/i18n';

/** The formats as a person knows them. */
export const FORMAT_NAMES: Record<ExportSettings['format'], string> = {
  keep: 'JPEG',
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  tiff: 'TIFF',
  pdf: 'PDF',
};

export const isLossy = ({ format }: Pick<ExportSettings, 'format'>) =>
  format !== 'png' && format !== 'tiff';

/** Settings in a line: "JPEG 80 · 2048 px". */
export function summaryOf(settings: ExportSettings, t: Translate): string {
  const { format, quality, size, colors } = settings;
  const px = (value: number) => `${value} ${size.unit}`;
  const large = {
    none: t('Full size'),
    box: `${size.width} × ${px(size.height)}`,
    dimensions: `${size.long} × ${px(size.short)}`,
    long: px(size.long),
    short: px(size.short),
    megapixels: `${size.megapixels} MP`,
    percent: `${size.percent}%`,
  }[size.fit];
  return [
    format === 'png' && colors !== null
      ? `PNG-8 ${colors}`
      : `${FORMAT_NAMES[format]}${isLossy(settings) ? ` ${quality}` : ''}`,
    settings.screens?.length
      ? settings.screens.map(({ scale }) => `${scale}×`).join(' ')
      : large,
  ].join(' · ');
}
