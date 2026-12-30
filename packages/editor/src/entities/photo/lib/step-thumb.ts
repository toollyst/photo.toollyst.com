import { letGoOfUrl } from '../../../shared/lib/image';
import type { StepResult } from '../model/types';

/*
 * A step's small picture, given an address by whoever first shows it: a
 * drag under a thousand layers makes each of theirs anew many times a
 * second, and only the rows in sight show one.
 */

/** Those whose picture has an address, or never will of this one. */
const waiting = new WeakSet<StepResult>();

/** A result whose `thumbUrl` is made as it is read. */
export function withThumb(
  result: Omit<StepResult, 'thumbUrl'>,
  thumb: Blob,
): StepResult {
  let url: string | null = null;
  const made: StepResult = {
    ...result,
    get thumbUrl() {
      waiting.delete(made);
      url ??= URL.createObjectURL(thumb);
      return url;
    },
  };
  waiting.add(made);
  return made;
}

/** Lets go of a result's small picture, where it was ever shown. */
export function letGoOfThumb(result: StepResult) {
  if (!waiting.delete(result)) letGoOfUrl(result.thumbUrl);
}
