import { describe, expect, it } from 'vitest';

import {
  DEFAULT_EXPORT,
  EXPORT_PRESETS,
  exportColorSpace,
  exportExtension,
  exportedBoards,
  exportedInfo,
  exportFileName,
  exportSize,
  exportSizing,
  exportSteps,
  infoOfAll,
  NO_INFO,
  normalizeExportSettings,
  SCREEN_SCALE_SETS,
  screenRuns,
  watermarkBox,
  withKeptLogo,
} from '../../src';

const settings = (value: unknown) => normalizeExportSettings(value);
const WIDE = { width: 6000, height: 4000 };
const TALL = { width: 4000, height: 6000 };

describe('export settings', () => {
  it('makes partial settings whole and keeps numbers in range', () => {
    const made = settings({
      format: 'webp',
      quality: 300,
      size: { fit: 'long', long: 1200, unit: 'feet' },
      sharpen: { for: 'screen' },
      naming: { template: '  ', start: -5 },
      bogus: true,
    });
    expect(made.format).toBe('webp');
    expect(made.quality).toBe(100);
    expect(made.size).toMatchObject({ fit: 'long', long: 1200, unit: 'px' });
    expect(made.sharpen).toEqual({ for: 'screen', amount: 'standard' });
    expect(made.naming).toEqual({
      template: '{name}',
      start: 0,
      extension: 'lower',
    });
    expect(settings({ format: 'gif' }).format).toBe(DEFAULT_EXPORT.format);
    // A preset read back the same.
    for (const preset of EXPORT_PRESETS) {
      expect(normalizeExportSettings(preset.settings)).toEqual(preset.settings);
    }
  });

  it('sizes each photo its own way round, never larger unless asked', () => {
    const long = settings({ size: { fit: 'long', long: 1200 } });
    expect(exportSize(long, WIDE)).toEqual({ width: 1200, height: 800 });
    expect(exportSize(long, TALL)).toEqual({ width: 800, height: 1200 });
    const short = settings({ size: { fit: 'short', short: 1000 } });
    expect(exportSize(short, WIDE)).toEqual({ width: 1500, height: 1000 });
    // Width & height: inside the box as it stands.
    const box = settings({ size: { fit: 'box', width: 1080, height: 1350 } });
    expect(exportSize(box, WIDE)).toEqual({ width: 1080, height: 720 });
    expect(exportSize(box, TALL)).toEqual({ width: 900, height: 1350 });
    // Dimensions: either way round.
    const dims = settings({
      size: { fit: 'dimensions', long: 1500, short: 1000 },
    });
    expect(exportSize(dims, TALL)).toEqual({ width: 1000, height: 1500 });
    const mp = settings({ size: { fit: 'megapixels', megapixels: 6 } });
    const six = exportSize(mp, WIDE);
    expect(six.width * six.height).toBeCloseTo(6e6, -4);
    const half = settings({ size: { fit: 'percent', percent: 50 } });
    expect(exportSize(half, WIDE)).toEqual({ width: 3000, height: 2000 });
    const bigger = settings({ size: { fit: 'long', long: 9000 } });
    expect(exportSize(bigger, WIDE)).toEqual(WIDE);
    const grow = settings({ size: { fit: 'long', long: 9000, enlarge: true } });
    expect(exportSize(grow, WIDE)).toEqual({ width: 9000, height: 6000 });
  });

  it('keeps a size asked past a canvas, and says what it really gets', () => {
    // Asked for 30,000 px: the setting keeps it (Photoshop's PSB is the floor).
    const huge = settings({
      size: { fit: 'long', long: 30000, enlarge: true },
    });
    expect(huge.size.long).toBe(30000);
    expect(settings({ size: { megapixels: 600 } }).size.megapixels).toBe(600);
    expect(settings({ size: { percent: 1000 } }).size.percent).toBe(1000);
    expect(settings({ size: { unit: 'in', long: 2270 } }).size.long).toBe(2270);
    // The file is as large as a canvas makes, and says it was asked more.
    expect(exportSizing(huge, WIDE)).toEqual({
      size: { width: 16384, height: 10923 },
      asked: { width: 30000, height: 20000 },
    });
    expect(exportSize(huge, WIDE)).toEqual({ width: 16384, height: 10923 });
    // Within a canvas, nothing to say.
    expect(exportSizing(settings({}), WIDE)).toEqual({ size: WIDE });
  });

  it('scales artboards with the picture as it came out, not as asked', () => {
    const boards = [{ name: 'A', x: 2000, y: 1000, width: 2000, height: 2000 }];
    // Asked ×10 (Export for Screens): 60,000 px, made 16,384.
    const [run] = screenRuns(
      settings({ screens: [{ scale: 10, suffix: '@10x', format: 'png' }] }),
    );
    const { size } = exportSizing(run.settings, WIDE);
    expect(size.width).toBe(16384);
    const [board] = exportedBoards(boards, WIDE, size);
    expect(board.x + board.width).toBeLessThanOrEqual(size.width);
    expect(board).toEqual({
      name: 'A',
      x: Math.round(2000 * (16384 / 6000)),
      y: Math.round(1000 * (size.height / 4000)),
      width: Math.round(2000 * (16384 / 6000)),
      height: Math.round(2000 * (size.height / 4000)),
    });
  });

  it('converts to another color space last, only where the file can say so', () => {
    expect(settings({ colorSpace: 'cmyk' }).colorSpace).toBe('srgb');
    const adobe = settings({ format: 'jpeg', colorSpace: 'adobe-rgb' });
    expect(exportColorSpace(adobe)).toBe('adobe-rgb');
    const steps = exportSteps(adobe, WIDE);
    expect(steps.slice(-2).map((step) => step.toolId)).toEqual([
      'layer:convert-profile',
      'layer:encode',
    ]);
    expect(steps.at(-2)?.values).toEqual({ space: 'adobe-rgb' });
    // The file layer embeds that space's profile where it writes the file.
    expect(steps.at(-1)?.values).toMatchObject({ profile: 'adobe-rgb' });
    // WebP can't say it: sRGB.
    const webp = settings({ format: 'webp', colorSpace: 'adobe-rgb' });
    expect(exportColorSpace(webp)).toBe(null);
    expect(exportSteps(webp, WIDE).map((step) => step.toolId)).not.toContain(
      'layer:convert-profile',
    );
    expect(exportSteps(webp, WIDE).at(-1)?.values).not.toHaveProperty(
      'profile',
    );
    // The photo's own format: as its encode chose.
    const keep = settings({ format: 'keep', colorSpace: 'display-p3' });
    expect(exportColorSpace(keep, { format: 'image/png' })).toBe('display-p3');
    expect(exportColorSpace(keep, { format: 'image/webp' })).toBe(null);
    // A preset saved before color spaces reads as sRGB.
    const { colorSpace: _, ...old } = DEFAULT_EXPORT;
    expect(
      normalizeExportSettings({}, old as typeof DEFAULT_EXPORT).colorSpace,
    ).toBe('srgb');
  });

  it('makes a PNG of few colors, and only a PNG', () => {
    expect(DEFAULT_EXPORT.colors).toBeNull();
    expect(settings({ colors: 16 }).colors).toBe(16);
    expect(settings({ colors: 1000 }).colors).toBe(256);
    // A preset saved before it reads as all the colors there are.
    const { colors: _, ...old } = DEFAULT_EXPORT;
    expect(
      normalizeExportSettings({}, old as typeof DEFAULT_EXPORT).colors,
    ).toBeNull();
    const fileOf = (value: unknown) =>
      exportSteps(settings(value), WIDE, { own: null }).at(-1)?.values;
    const few = fileOf({ format: 'png', colors: 16, bits: 16 });
    expect(few).toMatchObject({ format: 'image/png', png8: true, colors: 16 });
    expect(few).not.toHaveProperty('depth');
    expect(fileOf({ format: 'jpeg', colors: 16 })).not.toHaveProperty('png8');
    expect(fileOf({ format: 'png' })).not.toHaveProperty('png8');
  });

  it('writes the file at the bit depth asked, Auto as the photo’s own file has it', () => {
    expect(DEFAULT_EXPORT.bits).toBe('auto');
    expect(settings({ bits: 16 }).bits).toBe(16);
    expect(settings({ bits: 32 }).bits).toBe(32);
    // Not a depth: the base's.
    expect(settings({ bits: 12 }).bits).toBe('auto');
    expect(settings({ bits: '16' }).bits).toBe('auto');
    expect(
      normalizeExportSettings({ format: 'png' }, settings({ bits: 16 })).bits,
    ).toBe(16);
    // A preset saved before bit depths reads as Auto.
    const { bits: _, ...old } = DEFAULT_EXPORT;
    expect(normalizeExportSettings({}, old as typeof DEFAULT_EXPORT).bits).toBe(
      'auto',
    );
    const fileOf = (value: unknown, own?: Record<string, unknown>) =>
      exportSteps(settings(value), WIDE, { own: own ?? null }).at(-1)?.values;
    expect(fileOf({ format: 'tiff', bits: 32 })).toMatchObject({
      format: 'image/tiff',
      depth: 32,
    });
    expect(fileOf({ format: 'png', bits: 16 })).toMatchObject({ depth: 16 });
    // A format holding fewer is asked all the same: the file layer writes
    // its most and says so.
    expect(fileOf({ format: 'jpeg', bits: 16 })).toMatchObject({ depth: 16 });
    expect(fileOf({ format: 'tiff' })).not.toHaveProperty('depth');
    // Same as the photo chose: its depth at Auto, the one asked otherwise.
    const own = { format: 'image/png', depth: 16 };
    expect(fileOf({ format: 'keep' }, own)).toMatchObject({ depth: 16 });
    expect(fileOf({ format: 'keep', bits: 8 }, own)).toMatchObject({
      depth: 8,
    });
    // Every scale of Export for Screens at the same depth.
    for (const run of screenRuns(
      settings({ bits: 16, screens: SCREEN_SCALE_SETS.ios }),
    )) {
      expect(run.settings.bits).toBe(16);
    }
  });

  it('reads inches and centimetres at the resolution', () => {
    const print = settings({
      ppi: 300,
      size: { fit: 'long', long: 10, unit: 'in' },
    });
    expect(exportSize(print, WIDE)).toEqual({ width: 3000, height: 2000 });
    const cm = settings({
      ppi: 254,
      size: { fit: 'short', short: 10, unit: 'cm' },
    });
    expect(exportSize(cm, WIDE).height).toBe(1000);
  });

  it('becomes the layers the engine runs: size, sharpening, watermark, file', () => {
    const steps = exportSteps(
      settings({
        format: 'jpeg',
        quality: 80,
        limitKB: 300,
        size: { fit: 'long', long: 1200 },
        sharpen: { for: 'screen', amount: 'high' },
        watermark: { text: '© Ana', anchor: 'bottom-left', opacity: 50 },
      }),
      WIDE,
    );
    expect(steps.map((step) => step.toolId)).toEqual([
      'layer:resize',
      'layer:sharpen',
      'layer:text',
      'layer:encode',
    ]);
    expect(steps[0].values).toMatchObject({
      mode: 'exact',
      width: 1200,
      height: 800,
    });
    expect(steps[2].values).toMatchObject({
      text: '© Ana',
      position: 'bottom-left',
      opacity: 50,
    });
    expect(steps[3].values).toMatchObject({
      format: 'image/jpeg',
      mode: 'size',
      targetKB: 300,
    });
    // Full size, no sharpening, no mark: only the file.
    const plain = exportSteps(settings({ format: 'png', limitKB: 100 }), WIDE);
    expect(plain).toEqual([
      {
        toolId: 'layer:encode',
        values: { mode: 'quality', format: 'image/png', quality: 92 },
      },
    ]);
    // Same as the photo chose.
    const own = exportSteps(settings({ format: 'keep' }), WIDE, {
      own: { format: 'image/webp', quality: 60 },
    });
    expect(own[0].values).toMatchObject({ format: 'image/webp', quality: 60 });
  });

  it('sharpens for paper by its resolution, matte more than glossy', () => {
    const at = (medium: string, ppi: number) =>
      exportSteps(settings({ ppi, sharpen: { for: medium } }), WIDE).find(
        (step) => step.toolId === 'layer:sharpen',
      )?.values;
    expect(Number(at('matte', 300)?.amount)).toBeGreaterThan(
      Number(at('glossy', 300)?.amount),
    );
    expect(Number(at('glossy', 600)?.radius)).toBeGreaterThan(
      Number(at('glossy', 300)?.radius),
    );
  });

  it('places a picture watermark in its corner, its shape kept', () => {
    const mark = settings({
      watermark: { picture: 'logo', size: 20, inset: 5, anchor: 'top-right' },
    }).watermark;
    if (!mark) throw new Error('no watermark');
    expect(mark.text).toBeNull();
    const box = watermarkBox(mark, { width: 1000, height: 500 }, 2);
    // 200 px wide, 100 tall, 25 px (5 % of 500) from the top and right.
    expect(box.width).toBeCloseTo(0.2);
    expect(box.height).toBeCloseTo(0.2);
    expect(box.x).toBeCloseTo(1 - 0.025 - 0.2);
    expect(box.y).toBeCloseTo(0.05);
    const steps = exportSteps(settings({ watermark: mark }), WIDE, {
      pictureAspect: 2,
    });
    expect(steps[0]).toMatchObject({
      toolId: 'layer:image',
      values: { photos: ['logo'] },
    });
    expect(settings({ watermark: { text: '  ' } }).watermark).toBeNull();
  });

  it('keeps a picture watermark as a logo kept with the settings, drawn from its file', () => {
    const open = settings({
      watermark: { picture: 'logo-photo', size: 20, anchor: 'top-right' },
    });
    const logo = { id: 'a1b2c3', width: 400, height: 200 };
    const kept = withKeptLogo(open, logo);
    // No photo id left to dangle once that photo is closed.
    expect(kept.watermark).toMatchObject({ picture: null, text: null, logo });
    expect(kept.watermark?.size).toBe(20);
    // Read back as kept, it is the same.
    expect(normalizeExportSettings(JSON.parse(JSON.stringify(kept)))).toEqual(
      kept,
    );
    // Its own shape, whatever the caller says of a picture's.
    if (!kept.watermark) throw new Error('no watermark');
    const steps = exportSteps(kept, WIDE, { pictureAspect: 5 });
    expect(steps[0]).toEqual({
      toolId: 'layer:bitmap',
      values: {
        asset: 'a1b2c3',
        placement: watermarkBox(kept.watermark, WIDE, 2),
        opacity: kept.watermark.opacity,
      },
    });
    // Settings without a picture are as they were.
    expect(withKeptLogo(DEFAULT_EXPORT, logo)).toBe(DEFAULT_EXPORT);
  });

  it('a watermark is one of words, an open photo or a kept logo', () => {
    const logo = { id: 'kept', width: 2, height: 1 };
    const base = settings({ watermark: { logo, size: 30 } });
    expect(base.watermark).toMatchObject({ logo, text: null, picture: null });
    // A change of opacity keeps the logo.
    expect(
      normalizeExportSettings({ watermark: { opacity: 40 } }, base).watermark,
    ).toMatchObject({ logo, opacity: 40, size: 30 });
    // An open photo in its place takes it off.
    expect(
      normalizeExportSettings({ watermark: { picture: 'p' } }, base).watermark,
    ).toMatchObject({ logo: null, picture: 'p' });
    // Words, the logo said to be none.
    expect(
      normalizeExportSettings(
        { watermark: { text: '© Ana', logo: null } },
        base,
      ).watermark,
    ).toMatchObject({ logo: null, picture: null, text: '© Ana' });
    // Not a logo: none.
    for (const bad of [
      { id: '../x', width: 2, height: 1 },
      { id: 'x', width: 0, height: 1 },
      'x',
    ]) {
      expect(settings({ watermark: { logo: bad, text: '' } }).watermark).toBe(
        null,
      );
    }
  });

  it('names files from the template, safe for any system', () => {
    const facts = {
      name: 'IMG_0042',
      info: { ...NO_INFO, title: 'Harbour: dusk', rating: 4 },
      file: { taken: '2026-09-29T18:35:12', camera: 'FUJIFILM X-T5' },
      width: 1200,
      height: 800,
      today: '2026-10-20',
    };
    const naming = {
      template: '{taken}_{title}_{n:3}',
      start: 7,
      extension: 'lower',
    } as const;
    expect(exportFileName(naming, facts, 0)).toBe(
      '2026-09-29_Harbour- dusk_007',
    );
    expect(exportFileName(naming, facts, 5)).toBe(
      '2026-09-29_Harbour- dusk_012',
    );
    expect(
      exportFileName(
        { ...naming, template: '{name}-{width}x{height}-{rating}★-{what}' },
        facts,
        0,
      ),
    ).toBe('IMG_0042-1200x800-4★-{what}');
    expect(
      exportFileName(
        { ...naming, template: '{title}' },
        { ...facts, info: NO_INFO },
        0,
      ),
    ).toBe('IMG_0042');
    expect(exportExtension('jpg', { ...naming, extension: 'upper' })).toBe(
      'JPG',
    );
  });

  it('carries what the person wrote as asked', () => {
    const info = {
      ...NO_INFO,
      title: 'Harbour',
      keywords: ['sea'],
      creator: 'Ana',
      copyright: '© Ana',
      rating: 4,
      label: 'red' as const,
    };
    expect(exportedInfo(info, 'none')).toBeUndefined();
    expect(exportedInfo(info, 'all')).toEqual(info);
    // The rights alone: not how the person sorts their photos either.
    expect(exportedInfo(info, 'copyright')).toEqual({
      ...NO_INFO,
      creator: 'Ana',
      copyright: '© Ana',
    });
  });

  it('says of several photos in one file what they all say', () => {
    const one = {
      ...NO_INFO,
      title: 'Dusk',
      keywords: ['sea', 'Busan'],
      creator: 'Ana',
      copyright: '© Ana',
      rating: 4,
    };
    const other = { ...one, title: 'Dawn', keywords: ['busan'], rating: 5 };
    expect(infoOfAll([one])).toEqual(one);
    expect(infoOfAll([one, other])).toEqual({
      ...NO_INFO,
      keywords: ['Busan'],
      creator: 'Ana',
      copyright: '© Ana',
    });
    expect(infoOfAll([one, undefined])).toEqual(NO_INFO);
    expect(infoOfAll([undefined])).toBeUndefined();
  });
});

describe('Export for Screens', () => {
  it('keeps the sizes asked for, cleaned', () => {
    const settings = normalizeExportSettings({
      screens: [
        { scale: 2, suffix: '@2x', format: 'webp' },
        { scale: 2_000, suffix: 5, format: 'gif' },
      ],
    });
    expect(settings.screens).toEqual([
      { scale: 2, suffix: '@2x', format: 'webp' },
      { scale: 1_000, suffix: '', format: 'png' },
    ]);
    expect(normalizeExportSettings({ screens: [] }).screens).toBeNull();
  });

  it('makes a run for every scale, sized as a share of the full size', () => {
    const settings = normalizeExportSettings({
      screens: SCREEN_SCALE_SETS.ios,
      size: { fit: 'long', long: 100 },
    });
    const runs = screenRuns(settings);
    expect(runs.map((run) => run.suffix)).toEqual(['', '@2x', '@3x']);
    const photo = { width: 200, height: 100 };
    expect(runs.map((run) => exportSize(run.settings, photo))).toEqual([
      { width: 200, height: 100 },
      { width: 400, height: 200 },
      { width: 600, height: 300 },
    ]);
    expect(runs[1].settings.format).toBe('png');
    // Without screens: one run as set.
    expect(screenRuns(DEFAULT_EXPORT)).toEqual([
      { settings: DEFAULT_EXPORT, suffix: '', scale: 1 },
    ]);
  });
});
