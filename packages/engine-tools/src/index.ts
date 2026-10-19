import { type AnyTool, layerKindOf, layerSpecs } from '@photo/engine';
import { manualLayerTool } from './layers';

export { type LayerChoice, layerMenu } from './layers';
export { type TextPreset, textPresets } from './text-presets';
export { toolZone, ZONES, type Zone } from './zones';

/**
 * What a step can be: one engine layer, as `layer:<kind>`, with its name,
 * icon and summary. The engine says what can be done; there is no catalog
 * of tools over it.
 */
export const layerTools: readonly AnyTool[] = Object.keys(layerSpecs).flatMap(
  (kind) => manualLayerTool(kind) ?? [],
);

/** A step's layer (`layer:<kind>`), or nothing for any other id. */
export function getTool(id: string): AnyTool | undefined {
  const kind = layerKindOf(id);
  return kind ? manualLayerTool(kind) : undefined;
}
