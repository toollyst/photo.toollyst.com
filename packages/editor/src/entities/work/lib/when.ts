import { msg, type Translate, translate } from '../../../shared/i18n';

/** How long ago something was, as people say it. */
export type Ago =
  | { kind: 'now' }
  | { kind: 'minutes'; count: number }
  | { kind: 'today' }
  | { kind: 'yesterday' }
  | { kind: 'days'; count: number }
  | { kind: 'last-week' }
  | { kind: 'weeks'; count: number }
  | { kind: 'last-month' }
  | { kind: 'months'; count: number };

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Midnight of the day `at` falls on, in the person's time zone. */
const dayOf = (at: number) => {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

/** How long before `now` the moment `at` was. */
export function agoOf(at: number, now: number): Ago {
  const since = Math.max(0, now - at);
  if (since < MINUTE) return { kind: 'now' };
  if (since < 60 * MINUTE) {
    return { kind: 'minutes', count: Math.floor(since / MINUTE) };
  }
  const days = Math.round((dayOf(now) - dayOf(at)) / DAY);
  if (days <= 0) return { kind: 'today' };
  if (days === 1) return { kind: 'yesterday' };
  if (days < 7) return { kind: 'days', count: days };
  if (days < 14) return { kind: 'last-week' };
  if (days < 30) return { kind: 'weeks', count: Math.floor(days / 7) };
  if (days < 60) return { kind: 'last-month' };
  return { kind: 'months', count: Math.floor(days / 30) };
}

/** When a work was edited, for Recent: "Today", "3 days ago". */
const WHEN = {
  now: msg('Today'),
  minutes: msg('Today'),
  today: msg('Today'),
  yesterday: msg('Yesterday'),
  days: msg('{count} days ago'),
  'last-week': msg('Last week'),
  weeks: msg('{count} weeks ago'),
  'last-month': msg('Last month'),
  months: msg('{count} months ago'),
} satisfies Record<Ago['kind'], string>;

/** The top bar's save state: "Edited just now". */
const EDITED = {
  now: msg('Edited just now'),
  minutes: msg('Edited {count} min ago'),
  today: msg('Edited today'),
  yesterday: msg('Edited yesterday'),
  days: msg('Edited {count} days ago'),
  'last-week': msg('Edited last week'),
  weeks: msg('Edited {count} weeks ago'),
  'last-month': msg('Edited last month'),
  months: msg('Edited {count} months ago'),
} satisfies Record<Ago['kind'], string>;

const say = (texts: Record<Ago['kind'], string>, ago: Ago, t: Translate) =>
  t(texts[ago.kind], 'count' in ago ? { count: ago.count } : undefined);

/**
 * "Yesterday", in the reader's language: with `t` from `useT()` while
 * rendering, `translate` (the default) elsewhere.
 */
export const whenText = (
  at: number,
  t: Translate = translate,
  now = Date.now(),
) => say(WHEN, agoOf(at, now), t);

/** "Edited 5 min ago", in the reader's language (`t` as for `whenText`). */
export const editedText = (
  at: number,
  t: Translate = translate,
  now = Date.now(),
) => say(EDITED, agoOf(at, now), t);
