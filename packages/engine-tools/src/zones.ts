import { type AnyTool, getLayerSpec } from '@photo/engine';

/**
 * Where a tool's step sits in Pro, as in Photoshop: `canvas` operations
 * (crop, resize, rotate; maybe with file settings, like a passport photo)
 * shape the document under every layer, `export` settings (format, quality,
 * size) come after them all, and everything else is a `layer` in the stack.
 */
export type Zone = 'canvas' | 'layer' | 'export';

export const ZONES: readonly Zone[] = ['canvas', 'layer', 'export'];

/** Frames change the size too, but on their own they are decoration: layers, drawn in order. */
const DECORATION = new Set(['border']);

const zones = new Map<string, Zone>();

export function toolZone(tool: AnyTool): Zone {
  const known = zones.get(tool.id);
  if (known) return known;
  const roles = tool.layers.map((layer) => ({
    kind: layer.kind,
    role: getLayerSpec(layer.kind)?.role,
  }));
  const pixels = roles.some(({ role }) => role === 'pixel');
  const reframes = roles.some(
    ({ kind, role }) => role === 'geometry' && !DECORATION.has(kind),
  );
  const zone: Zone =
    roles.length && roles.every(({ role }) => role === 'output')
      ? 'export'
      : !pixels && reframes
        ? 'canvas'
        : 'layer';
  zones.set(tool.id, zone);
  return zone;
}
