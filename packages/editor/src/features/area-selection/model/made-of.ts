import { areaLooks, type PhotoDocument } from '@photo/doc';
import {
  type Area,
  areaModelItems,
  isAreaAlone,
  type Size,
  stableStringify,
} from '@photo/engine';

import { useModelsHere } from '../../../shared/models';

/** Everything a selection's mask is drawn from, by name: another name, another mask. */
export const madeOf = (
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  area: Area,
  { width, height }: Size,
) =>
  `${width}×${height} ${stableStringify(isAreaAlone(area) ? area : areaLooks(document, area))}`;

/** Whether the models it takes are on this device; undefined until that is known. */
export function modelsHere(area: Area): boolean | undefined {
  const here = areaModelItems(area).map(
    (item) => useModelsHere.getState()[item]?.here,
  );
  return here.includes(undefined) ? undefined : !here.includes(false);
}
