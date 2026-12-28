import { keptHow } from './kept';
import { placeFor } from './place';
import { runExport } from './run';
import { runsOf } from './use-choice';

/** Exports photos as the last ones were: the same presets, in the same folder, nothing asked. */
export async function exportAgain(ids: readonly string[], isPhone: boolean) {
  const { on, folder, existing } = keptHow();
  const to = await placeFor(folder, existing, isPhone);
  if (to) await runExport({ ids, runs: runsOf(on), to });
}
