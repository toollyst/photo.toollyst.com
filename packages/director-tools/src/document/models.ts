// The models an edit takes, had on this device before it is worked out.

import { RUN_META, type ToolContext } from '@photo/director-mcp';

import type { ModelsDeps } from '../models/provider';

const megabytes = (bytes: number) => `${Math.round(bytes / 100_000) / 10} MB`;

/**
 * Has the models `needed` (catalog items) on this device. A call of its own
 * waits for them, told how far they are. A script's time would run out in
 * the wait: they start downloading, and it is told so at once; `not`: what
 * wasn't done, a sentence without its stop.
 */
export async function haveModels(
  deps: ModelsDeps,
  context: ToolContext,
  needed: readonly string[],
  not: string,
) {
  if (!needed.length) return;
  const items = await deps.modelItems(context);
  const missing = needed.flatMap(
    (id) => items.find((each) => each.item === id && !each.onDevice) ?? [],
  );
  if (!missing.length) return;
  const getting = Promise.all(
    missing.map(({ item }) => deps.manageModel(context, item, 'download')),
  );
  if (!context.meta[RUN_META]) {
    await getting;
    return;
  }
  // It goes on without the script; the next call finds it here, or asks again.
  getting.catch(() => undefined);
  const names = missing.map(({ name }) => name).join(' and ');
  const bytes = missing.reduce((sum, { bytes }) => sum + bytes, 0);
  throw new Error(
    `The model that finds this (${names}, ${megabytes(bytes)}) is not on this device yet and is downloading now. ${not}: call this again once photo.models() says it is on this device.`,
  );
}
