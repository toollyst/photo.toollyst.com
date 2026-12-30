import {
  type ColorSettings,
  type ColorShow,
  colorViewAsset,
  knowPress,
  knowsPress,
  renderEngine,
} from '@photo/engine';

import { assetBlob } from '../model/assets';

/** Brings a document's printer profile to this window, for what converts with it here. */
export async function pressHere(
  color: ColorSettings | undefined,
): Promise<void> {
  const press = color?.press;
  if (!press || knowsPress(press) || 'icc' in press) return;
  const tables = assetBlob(press.asset);
  if (!tables) throw new Error('The printer’s profile is missing.');
  knowPress(press.asset, new Uint8Array(await tables.arrayBuffer()));
}

/** How many views the worker keeps: gone back and forth between, none is given again. */
const KEPT = 4;
const given: string[] = [];

/**
 * Settings shown a way, given to the render worker, which works out what
 * they make of colors: named by what it is, so the same is given once.
 */
export async function colorView(
  color: ColorSettings | undefined,
  show: ColorShow,
): Promise<string> {
  await pressHere(color);
  const view = colorViewAsset(color, show);
  const { id } = view;
  const at = given.indexOf(id);
  if (at >= 0) given.splice(at, 1);
  else renderEngine.asset(id, view.blob);
  given.push(id);
  if (given.length > KEPT) renderEngine.asset(given.shift() as string, null);
  return id;
}
