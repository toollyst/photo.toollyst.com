import { type AnyTool, layerKindOf, layerSpecs } from '@photo/engine';
import { manualLayerTool } from './layers';

export {
  BRUSH_GROUPS,
  type BrushGroup,
  OUR_BRUSHES,
  type OurBrush,
  ourBrush,
} from './brushes';
export {
  groupedKinds,
  hiddenSettings,
  type SettingGroup,
  settingGroups,
} from './groups';
export { shownNumber } from './labels';
export { type LayerChoice, layerMenu } from './layers';
export { type TextPreset, textPresets } from './text-presets';
export { changeText, valueText } from './value-text';
export {
  type LayerVariant,
  layerVariants,
  startVariant,
  stepName,
} from './variants';
export { toolZone, ZONES, type Zone } from './zones';

/**
 * What a step can be: one engine layer, as `layer:<kind>`, with its name,
 * icon and summary. The engine says what can be done; there is no catalog
 * of tools over it.
 */
export const layerTools: readonly AnyTool[] = Object.keys(layerSpecs).flatMap(
  (kind) => manualLayerTool(kind) ?? [],
);

/** Each id's tool, once: settling a document of thousands of layers asks for each a few times. */
const tools = new Map<string, AnyTool>();

/** A step's layer (`layer:<kind>`), or nothing for any other id. */
export function getTool(id: string): AnyTool | undefined {
  const known = tools.get(id);
  if (known) return known;
  const kind = layerKindOf(id);
  const tool = kind ? manualLayerTool(kind) : undefined;
  if (tool) tools.set(id, tool);
  return tool;
}
