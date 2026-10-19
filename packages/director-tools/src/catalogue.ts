// What can go on a photo, as an agent reads it: the elements (one engine
// layer each, `layer:<kind>`) as the Add layer menu groups them, and every
// engine layer with its fields. help gives them as text. What the engine
// or @photo/engine-tools adds shows here by itself.

import type { JsonObject } from '@photo/director-mcp';
import { photoFields, stepsAreHeavy } from '@photo/doc';
import {
  type AnyTool,
  defaultValues,
  type FormValues,
  getLayerSpec,
  layerKindOf,
  layerSpecs,
} from '@photo/engine';
import { layerMenu, toolZone } from '@photo/engine-tools';

import { toolFields, toolInput } from './schema';

/** Whether an element downloads and runs a model (subject cutout) the first time. */
const isHeavy = (element: AnyTool) => stepsAreHeavy([{ toolId: element.id }]);

/** The other photos a step of this element starts filled with. */
const combinesPhotos = (element: AnyTool) => photoFields(element).length > 0;

/** What an element that runs a model takes. */
export const MODEL_NOTE =
  'Finds the subject with a model downloaded the first time (about 5 MB), and takes a few seconds.';

/** An element as the Add layer menu has it: its id and the values it starts with. */
export type ElementEntry = {
  toolId: string;
  name: string;
  values?: FormValues;
};

/** The elements, in the Add layer menu's groups. */
export const elementGroups = (): { label: string; items: ElementEntry[] }[] =>
  layerMenu.map((group) => ({
    label: group.label,
    items: group.items.map((item) => ({
      toolId: item.toolId,
      name: item.name,
      ...(item.values ? { values: item.values } : {}),
    })),
  }));

/** Every engine layer: each is an element (`layer:<kind>`). */
export const engineLayers = () =>
  Object.keys(layerSpecs).map((kind) => {
    const spec = getLayerSpec(kind);
    return {
      kind,
      label: spec?.label ?? kind,
      description: spec?.description ?? '',
    };
  });

/** One element in full: what help says of it. */
export function elementDetail(found: AnyTool) {
  const defaults = defaultValues(found);
  return {
    element: found,
    kind: layerKindOf(found.id),
    zone: toolZone(found),
    /** Its fields as an agent sets them. */
    input: toolInput(found),
    /** The default of each field an agent sets. */
    defaults: Object.fromEntries(
      Object.keys(toolFields(found)).map((key) => [key, defaults[key]]),
    ) as JsonObject,
    combinesPhotos: combinesPhotos(found),
    heavy: isHeavy(found),
  };
}
