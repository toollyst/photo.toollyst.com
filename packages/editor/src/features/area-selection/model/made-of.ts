import { areaSeen, type PhotoDocument } from '@photo/doc';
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
  document: Pick<PhotoDocument, 'steps' | 'groups' | 'drawn'>,
  area: Area,
  { width, height }: Size,
) =>
  `${width}×${height} ${stableStringify(isAreaAlone(area) ? area : areaSeen(document, area))}`;

/** The items of the models an area is found by. */
export const itemsOf = (area: Area): string[] => areaModelItems(area);

/** Whether the models it takes are on this device; undefined until that is known. */
export function modelsHere(area: Area): boolean | undefined {
  const here = areaModelItems(area).map(
    (item) => useModelsHere.getState()[item]?.here,
  );
  return here.includes(undefined) ? undefined : !here.includes(false);
}
