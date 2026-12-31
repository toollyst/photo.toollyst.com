import type { LayerData } from './types';

/*
 * A prop path is `<layerId>.<prop>`. Props are one level deep; a prop's value
 * can itself be an object (a rect), which is replaced as a whole.
 */

export function splitPath(path: string): [layerId: string, prop: string] {
  const dot = path.indexOf('.');
  if (dot < 0) throw new Error(`Invalid prop path "${path}"`);
  return [path.slice(0, dot), path.slice(dot + 1)];
}

export function readPath(layers: readonly LayerData[], path: string): unknown {
  const [layerId, prop] = splitPath(path);
  return layers.find((layer) => layer.id === layerId)?.props[prop];
}

/** Writes in place. Only call it on layers you own (e.g. freshly cloned). */
export function writePath(
  layers: readonly LayerData[],
  path: string,
  value: unknown,
): void {
  const [layerId, prop] = splitPath(path);
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) throw new Error(`No layer "${layerId}" for path "${path}"`);
  layer.props[prop] = value;
}
