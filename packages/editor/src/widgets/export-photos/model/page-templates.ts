import { settings } from '../../../shared/platform';
import { KIND_IDS, type KindId, kindOf, type PageSettings } from './page-kinds';

/*
 * The person's own templates of a print, a book …, by name, and how each
 * was last made, for the next; kept on this device:
 *   toollyst:page-templates   { [kind]: { name, settings }[] }
 *   toollyst:page-last        { kind, [kind]: settings }
 */

const TEMPLATES = 'toollyst:page-templates';
const LAST = 'toollyst:page-last';

const read = (key: string): Record<string, unknown> => {
  try {
    const kept: unknown = JSON.parse(settings().get(key) ?? 'null');
    return kept && typeof kept === 'object' && !Array.isArray(kept)
      ? (kept as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

export type OwnTemplate<Id extends KindId> = {
  name: string;
  settings: PageSettings[Id];
};

export function ownTemplates<Id extends KindId>(id: Id): OwnTemplate<Id>[] {
  const kept = read(TEMPLATES)[id];
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((each) =>
    typeof each?.name === 'string' && each.name.trim()
      ? [{ name: each.name, settings: kindOf(id).normalize(each.settings) }]
      : [],
  );
}

/** Keeps a kind's templates as they are now. Throws when the device can't. */
export function keepTemplates<Id extends KindId>(
  id: Id,
  templates: readonly OwnTemplate<Id>[],
) {
  settings().set(
    TEMPLATES,
    JSON.stringify({ ...read(TEMPLATES), [id]: templates }),
  );
}

/** How a kind was last made, or as it starts. */
export function lastSettings<Id extends KindId>(id: Id): PageSettings[Id] {
  const kind = kindOf(id);
  const kept = read(LAST)[id];
  return kept ? kind.normalize(kept) : kind.defaults();
}

/** The kind last made; a print, when none was. */
export function lastKind(): KindId {
  const { kind } = read(LAST);
  return KIND_IDS.includes(kind as KindId) ? (kind as KindId) : 'print';
}

export function keepLast<Id extends KindId>(id: Id, made: PageSettings[Id]) {
  try {
    settings().set(
      LAST,
      JSON.stringify({ ...read(LAST), kind: id, [id]: made }),
    );
  } catch {
    // Asked again next time.
  }
}
