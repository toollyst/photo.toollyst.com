import { type LayerData, materialize, type ToolRequest } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

/*
 * A step's layers (the engine's `materialize`), made once per step. Edits
 * never change a step in place (each makes new values), so the layers of a
 * step an edit kept are the ones made before: after an edit of one layer of
 * a document of tens of thousands, its jobs, the photos it reads and its
 * assets make the layers of that one step again, not of all of them.
 * Matched by the step's values object, its tool and its overrides. The
 * layers are frozen, each and its props: whoever wants other props makes
 * a new layer.
 */

type Made = {
  toolId: string;
  overrides: ToolRequest['overrides'];
  layers: LayerData[];
};

const made = new WeakMap<object, Made>();

/** The layers a step draws, as `materialize` makes them; null for an unknown tool. */
export function stepLayers(step: ToolRequest): LayerData[] | null {
  const key: object | undefined =
    typeof step.values === 'object' && step.values !== null
      ? step.values
      : undefined;
  const known = key && made.get(key);
  if (
    known &&
    known.toolId === step.toolId &&
    known.overrides === step.overrides
  ) {
    return known.layers;
  }
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const layers = materialize(tool, step).map((layer) =>
    Object.freeze({ ...layer, props: Object.freeze(layer.props) }),
  );
  Object.freeze(layers);
  if (key)
    made.set(key, {
      toolId: step.toolId,
      overrides: step.overrides,
      layers,
    });
  return layers;
}
