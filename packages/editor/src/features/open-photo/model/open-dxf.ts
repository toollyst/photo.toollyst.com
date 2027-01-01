import { type DxfUnit, renderEngine, type Unit } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { announceSkipped, openDrawing } from './open-svg';

/*
 * DXF files, AutoCAD's exchange files, come in as SVG files do: a layer for
 * each of theirs, as large as the thing drawn is, measured in its unit.
 */

export const isDxfFile = (file: File) =>
  /^(image\/vnd\.dxf|application\/dxf)$/.test(file.type) ||
  /\.dxf$/i.test(file.name);

/** AutoCAD's own files, which only AutoCAD's makers say how to read. */
export const isDwgFile = (file: File) => /\.dwg$/i.test(file.name);

/** What a thing drawn in each is measured in here. */
const MEASURED: Readonly<Record<DxfUnit, Unit>> = {
  mm: 'mm',
  cm: 'cm',
  m: 'cm',
  in: 'in',
  ft: 'in',
  other: 'mm',
};

/** Opens DXF files as new photos with their layers. Returns their photo ids. */
export async function openDxfFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    try {
      const drawing = await renderEngine.readDrawing(file);
      const { ppi, unit, guessed } = drawing;
      const opened = await openDrawing(
        drawing,
        { name: file.name, from: file },
        { ppi, units: MEASURED[unit] },
      );
      ids.push(opened.photoId);
      announceSkipped(file.name, opened.skipped);
      if (!guessed) continue;
      toast.add({
        type: 'info',
        title:
          unit === 'in'
            ? translate('{name} is taken to be in inches', {
                name: shortenMiddle(file.name),
              })
            : translate('{name} is taken to be in millimeters', {
                name: shortenMiddle(file.name),
              }),
        description: translate('The file doesn’t say its unit.'),
        timeout: 8000,
      });
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate(
          error instanceof Error && /nothing drawn/.test(error.message)
            ? 'There is nothing drawn in this DXF file.'
            : 'It is not a DXF drawing, or it is damaged.',
        ),
      });
    }
  }
  return ids;
}

/** Says what to do with a DWG file. */
export function tellDwg(files: readonly File[]) {
  for (const { name } of files) {
    toast.add({
      type: 'error',
      title: translate("Couldn't open {name}", { name: shortenMiddle(name) }),
      description: translate(
        'A DWG file opens once it is saved as DXF (in AutoCAD: Save As, DXF).',
      ),
      timeout: 8000,
    });
  }
}
