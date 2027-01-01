import { sharpening } from './export-settings';
import {
  type Box,
  cellPages,
  guideSteps,
  INCH,
  lineOf,
  type PrintPage,
  type PrintPhoto,
  type PrintSettings,
  placementOf,
  printPageSize,
  rectangle,
  words,
} from './print';

/*
 * The pages a print makes: photos in their cells, or each across sheets to
 * be put together (Illustrator's Print › Tile), larger than any one paper.
 */

/** How the sheets a photo is across lie, in the paper's unit: what of it each shows, and how many there are. */
function sheetsOf(
  settings: PrintSettings,
  size: PrintPhoto['size'],
): {
  /** The photo put together. */
  whole: { width: number; height: number };
  /** What a sheet shows of it. */
  room: { width: number; height: number };
  /** From one sheet's to the next one's. */
  step: { x: number; y: number };
  columns: number;
  rows: number;
  /** The paper turned a quarter, as fewer are needed so. */
  turned: boolean;
} | null {
  const { page, margins, tiles, rotate } = settings;
  const whole = {
    width: tiles.width,
    height: (tiles.width * size.height) / Math.max(1, size.width),
  };
  const laid = (turned: boolean) => {
    const [across, down] = turned
      ? [page.height, page.width]
      : [page.width, page.height];
    const room = {
      width: across - margins.left - margins.right,
      height: down - margins.top - margins.bottom,
    };
    const step = {
      x: room.width - tiles.overlap,
      y: room.height - tiles.overlap,
    };
    if (step.x <= 0 || step.y <= 0) return null;
    // A rounding's width over is no sheet of its own.
    const over = 1e-6;
    const count = (length: number, one: number, next: number) =>
      length <= one + over ? 1 : 1 + Math.ceil((length - one - over) / next);
    return {
      whole,
      room,
      step,
      columns: count(whole.width, room.width, step.x),
      rows: count(whole.height, room.height, step.y),
      turned,
    };
  };
  const standing = laid(false);
  const lying = rotate ? laid(true) : null;
  if (!standing || !lying) return standing ?? lying;
  return lying.columns * lying.rows < standing.columns * standing.rows
    ? lying
    : standing;
}

/** Each photo across its sheets, a row after the other from its top left. */
function tiledPages(
  settings: PrintSettings,
  photos: readonly PrintPhoto[],
): PrintPage[] {
  const { margins, background } = settings;
  const { brightness, contrast } = settings.adjust;
  const inches = INCH[settings.page.unit];
  return photos.flatMap(({ id, size }, photo) => {
    const sheets = sheetsOf(settings, size);
    if (!sheets) return [];
    const { whole, room, step, columns, rows, turned } = sheets;
    const paper = turned
      ? {
          ...settings.page,
          width: settings.page.height,
          height: settings.page.width,
        }
      : settings.page;
    const page = printPageSize({ ...settings, page: paper });
    const px = (length: number) => length * inches * page.ppi;
    const sharpen = sharpening({ sharpen: settings.sharpen, ppi: page.ppi });
    const inside: Box = {
      x: px(margins.left),
      y: px(margins.top),
      width: px(room.width),
      height: px(room.height),
    };
    return Array.from({ length: columns * rows }, (_, index): PrintPage => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const box: Box = {
        x: inside.x - px(column * step.x),
        y: inside.y - px(row * step.y),
        width: px(whole.width),
        height: px(whole.height),
      };
      /** What is this sheet's own, up to where the next lies over it. */
      const own: Box = {
        x: inside.x,
        y: inside.y,
        width: Math.min(
          column < columns - 1 ? px(step.x) : inside.width,
          box.x + box.width - inside.x,
        ),
        height: Math.min(
          row < rows - 1 ? px(step.y) : inside.height,
          box.y + box.height - inside.y,
        ),
      };
      // The photo goes on past what a printer reaches: the margins over it.
      const right = inside.x + inside.width;
      const bottom = inside.y + inside.height;
      const edges: Box[] = [
        { x: 0, y: 0, width: page.width, height: inside.y },
        { x: 0, y: bottom, width: page.width, height: page.height - bottom },
        { x: 0, y: 0, width: inside.x, height: page.height },
        { x: right, y: 0, width: page.width - right, height: page.height },
      ].filter(({ width, height }) => width > 0 && height > 0);
      const line = lineOf(8, page.ppi);
      const steps = [
        {
          toolId: 'layer:image',
          values: {
            photos: [id],
            placement: placementOf(box, page),
            fit: 'stretch',
          },
        },
        ...(brightness || contrast
          ? [{ toolId: 'layer:adjust', values: { brightness, contrast } }]
          : []),
        ...edges.map((edge) => rectangle(edge, page, background)),
        ...guideSteps([own], page, settings.guides),
        ...(settings.pageNumbers
          ? [
              words(
                `${row + 1}–${column + 1} (${index + 1} / ${columns * rows})`,
                {
                  x: inside.x,
                  y: bottom + Math.max(0, (page.height - bottom - line) / 2),
                  width: inside.width,
                  height: line,
                },
                page,
                { size: 8, color: '#666666' },
                'right' as const,
              ),
            ]
          : []),
        ...(sharpen ? [{ toolId: 'layer:sharpen', values: sharpen }] : []),
        {
          toolId: 'layer:encode',
          values: {
            mode: 'quality',
            format: 'image/jpeg',
            quality: settings.quality,
          },
        },
      ];
      return {
        width: page.width,
        height: page.height,
        points: {
          width: paper.width * inches * 72,
          height: paper.height * inches * 72,
        },
        background,
        steps,
        slots: [{ ...box, photo }],
        ...(page.asked ? { askedPpi: page.asked } : {}),
      };
    });
  });
}

/** The pages a print makes of `photos`, in order; empty when there is nothing to print or no cell fits the page. */
export const printPages = (
  settings: PrintSettings,
  photos: readonly PrintPhoto[],
): PrintPage[] =>
  settings.layout === 'tiles'
    ? tiledPages(settings, photos)
    : cellPages(settings, photos);
