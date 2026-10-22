import { msg } from '../i18n';

/** How long the picture generator may stay ready after its last picture. */
export const GENERATOR_KEEPS: readonly { ms: number; label: string }[] = [
  { ms: 0, label: msg('Until it is done') },
  { ms: 60_000, label: msg('1 minute') },
  { ms: 5 * 60_000, label: msg('5 minutes') },
  { ms: 15 * 60_000, label: msg('15 minutes') },
  { ms: 60 * 60_000, label: msg('1 hour') },
];

/** The words for a time the generator is kept ready (the closest choice). */
export const generatorKeepLabel = (ms: number) =>
  GENERATOR_KEEPS.reduce((best, each) =>
    Math.abs(each.ms - ms) < Math.abs(best.ms - ms) ? each : best,
  ).label;
