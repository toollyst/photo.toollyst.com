import { parseTable } from '@photo/engine';

import type {
  DataSet,
  DocumentVariable,
  DocumentVariables,
  PhotoDocument,
  Step,
  VariableKind,
} from '../document';
import { chained, type Edit } from '../edit';
import { editText } from '../text/text-style';

/*
 * Photoshop's variables and data sets (Image › Variables, File › Export ›
 * Data Sets as Files): a variable names one value of a layer (whether it
 * shows, a text layer's words, an image layer's picture), and a data set
 * gives each variable a value, so one design makes a picture a row of a
 * spreadsheet. Kept beside the layers; applying a set is an edit like any
 * other, one undo. Pure: the editor resolves a picture's value (an open
 * photo's id or name) and draws a set without keeping it.
 */

const listOf = (photo: PhotoDocument) => photo.variables?.list ?? [];
const setsOf = (photo: PhotoDocument) => photo.variables?.sets ?? [];

/** The kinds a step can carry: visibility always, words on text, a picture on an image. */
function kindsOf(step: Step | undefined): VariableKind[] {
  if (!step) return ['visibility'];
  if (step.toolId === 'layer:text') return ['visibility', 'text'];
  if (step.toolId === 'layer:image') return ['visibility', 'picture'];
  return ['visibility'];
}

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

export const layerExists = (photo: PhotoDocument, id: string) =>
  !!stepOf(photo, id) || !!photo.groups[id];

/** A name not yet taken (ignoring case): as given, or with a number after it. */
export function freeName(
  taken: readonly { name: string }[] | Set<string>,
  wanted: string,
) {
  const names =
    taken instanceof Set
      ? taken
      : new Set(taken.map((each) => each.name.toLowerCase()));
  let name = wanted;
  for (let n = 2; names.has(name.toLowerCase()); n++) name = `${wanted} ${n}`;
  names.add(name.toLowerCase());
  return name;
}

export const withVariables = (
  photo: PhotoDocument,
  variables: DocumentVariables,
  label: string,
): Omit<Edit<never>, 'result'> => ({
  label,
  steps: photo.steps,
  selection: photo.selection,
  variables,
});

/** A variable by id, or by name (ignoring case). */
export function variableOf(
  photo: PhotoDocument,
  idOrName: string,
): DocumentVariable | undefined {
  const list = listOf(photo);
  return (
    list.find((each) => each.id === idOrName) ??
    list.find((each) => each.name.toLowerCase() === idOrName.toLowerCase())
  );
}

/** A data set by id, or by name (ignoring case). */
export function dataSetOf(
  photo: PhotoDocument,
  idOrName: string,
): DataSet | undefined {
  const sets = setsOf(photo);
  return (
    sets.find((each) => each.id === idOrName) ??
    sets.find((each) => each.name.toLowerCase() === idOrName.toLowerCase())
  );
}

/**
 * A variable on a layer (a step or a layer's group id): `visibility` on
 * any, `text` on a text layer, `picture` on an image layer. Its id; null
 * when the layer can't carry it or already has one of that kind.
 */
export function defineVariable(
  photo: PhotoDocument,
  given: { layer: string; kind: VariableKind; name?: string },
): Edit<string> | null {
  const list = listOf(photo);
  if (!layerExists(photo, given.layer)) return null;
  const step = stepOf(photo, given.layer);
  if (photo.groups[given.layer] && given.kind !== 'visibility') return null;
  if (!kindsOf(step).includes(given.kind)) return null;
  const twin = list.some(
    (each) => each.layer === given.layer && each.kind === given.kind,
  );
  if (twin) return null;
  const id = crypto.randomUUID();
  const variable: DocumentVariable = {
    id,
    name: freeName(list, given.name?.trim() || `variable${list.length + 1}`),
    kind: given.kind,
    layer: given.layer,
  };
  return {
    ...withVariables(
      photo,
      { ...photo.variables, list: [...list, variable] },
      'New variable',
    ),
    result: id,
  };
}

/** A variable renamed; null when there is none or the name is the same. */
export function renameVariable(
  photo: PhotoDocument,
  id: string,
  name: string,
): Edit<true> | null {
  const list = listOf(photo);
  const variable = variableOf(photo, id);
  const wanted = name.trim();
  if (!variable || !wanted || wanted === variable.name) return null;
  const others = list.filter((each) => each.id !== variable.id);
  const next = { ...variable, name: freeName(others, wanted) };
  return {
    ...withVariables(
      photo,
      {
        ...photo.variables,
        list: list.map((each) => (each.id === variable.id ? next : each)),
      },
      'Rename variable',
    ),
    result: true,
  };
}

/** A variable taken away, and its values from every data set; the layer stays as it is. */
export function removeVariable(
  photo: PhotoDocument,
  id: string,
): Edit<true> | null {
  const variable = variableOf(photo, id);
  if (!variable) return null;
  const named = photo.variables?.named;
  return {
    ...withVariables(
      photo,
      {
        ...(named && named !== variable.id ? { named } : {}),
        list: listOf(photo).filter((each) => each.id !== variable.id),
        sets: setsOf(photo).map((set) => {
          const { [variable.id]: _gone, ...values } = set.values;
          return { ...set, values };
        }),
      },
      'Delete variable',
    ),
    result: true,
  };
}

/** A variable's value as its layer is now. */
function currentValue(
  photo: PhotoDocument,
  variable: DocumentVariable,
): string | boolean | undefined {
  const step = stepOf(photo, variable.layer);
  if (variable.kind === 'visibility') {
    return step?.enabled ?? photo.groups[variable.layer]?.enabled;
  }
  if (!step) return undefined;
  if (variable.kind === 'text') {
    return typeof step.values.text === 'string' ? step.values.text : undefined;
  }
  const photos = step.values.photos;
  return Array.isArray(photos) && typeof photos[0] === 'string'
    ? photos[0]
    : undefined;
}

/** What a sheet says for shown and hidden, in the languages of the screens. */
const SHOWN = new Set(
  'true visible yes y on show shown 1 o ○ ✓ 예 네 표시 보임'.split(' '),
);
const HIDDEN = new Set(
  'false invisible no n off hide hidden 0 x × ✗ 아니오 아니요 숨김'.split(' '),
);

/** A value as a variable of its kind takes it: yes or no for visibility (true, visible, yes, 1 …), words otherwise. */
export function valueFor(
  kind: VariableKind,
  value: unknown,
): string | boolean | null {
  if (kind === 'visibility') {
    if (typeof value === 'boolean') return value;
    const word = String(value ?? '')
      .trim()
      .toLowerCase();
    return SHOWN.has(word) ? true : HIDDEN.has(word) ? false : null;
  }
  if (typeof value !== 'string') return null;
  return kind === 'picture' ? value.trim() || null : value;
}

/** Values given by variable id or name, as a set keeps them; and the names that are no variable. */
function valuesOf(
  photo: PhotoDocument,
  given: Record<string, unknown>,
): { values: Record<string, string | boolean>; unknown: string[] } {
  const values: Record<string, string | boolean> = {};
  const unknown: string[] = [];
  for (const [key, raw] of Object.entries(given)) {
    const variable = variableOf(photo, key);
    const value = variable ? valueFor(variable.kind, raw) : null;
    if (variable && value !== null) values[variable.id] = value;
    else unknown.push(key);
  }
  return { values, unknown };
}

/**
 * A new data set: each variable's value as its layer is now, changed by
 * `values` (by variable id or name). Its id.
 */
export function addDataSet(
  photo: PhotoDocument,
  given: { name?: string; values?: Record<string, unknown> } = {},
): Edit<string> | null {
  const sets = setsOf(photo);
  if (!listOf(photo).length) return null;
  const now: Record<string, string | boolean> = {};
  for (const variable of listOf(photo)) {
    const value = currentValue(photo, variable);
    if (value !== undefined) now[variable.id] = value;
  }
  const id = crypto.randomUUID();
  const set: DataSet = {
    id,
    name: freeName(sets, given.name?.trim() || `Data Set ${sets.length + 1}`),
    values: { ...now, ...valuesOf(photo, given.values ?? {}).values },
  };
  return {
    ...withVariables(
      photo,
      { ...photo.variables, sets: [...sets, set] },
      'New data set',
    ),
    result: id,
  };
}

/** A data set renamed, or some of its values changed (by variable id or name). */
export function changeDataSet(
  photo: PhotoDocument,
  id: string,
  change: { name?: string; values?: Record<string, unknown> },
): Edit<true> | null {
  const set = dataSetOf(photo, id);
  if (!set) return null;
  const sets = setsOf(photo);
  const wanted = change.name?.trim();
  const next: DataSet = {
    ...set,
    ...(wanted && wanted !== set.name
      ? {
          name: freeName(
            sets.filter((each) => each.id !== set.id),
            wanted,
          ),
        }
      : {}),
    values: { ...set.values, ...valuesOf(photo, change.values ?? {}).values },
  };
  if (JSON.stringify(next) === JSON.stringify(set)) return null;
  return {
    ...withVariables(
      photo,
      {
        ...photo.variables,
        sets: sets.map((each) => (each.id === set.id ? next : each)),
      },
      'Change data set',
    ),
    result: true,
  };
}

/** A data set taken away. */
export function removeDataSet(
  photo: PhotoDocument,
  id: string,
): Edit<true> | null {
  const set = dataSetOf(photo, id);
  if (!set) return null;
  return {
    ...withVariables(
      photo,
      {
        ...photo.variables,
        sets: setsOf(photo).filter((each) => each.id !== set.id),
      },
      'Delete data set',
    ),
    result: true,
  };
}

/**
 * Data sets from a sheet (Photoshop's Import Data Set: a text file of
 * tab or comma separated values): its first row names the variables, each
 * row after it is a set ("Data Set 1" …). Replaces the sets there were,
 * or adds to them. How many came in, and the columns that are no
 * variable; null when none did.
 */
export function importDataSets(
  photo: PhotoDocument,
  text: string,
  { replace = true }: { replace?: boolean } = {},
): Edit<{ sets: number; unknown: string[] }> | null {
  const [names, ...rows] = parseTable(text);
  if (!names || !rows.length || !listOf(photo).length) return null;
  const kept = replace ? [] : setsOf(photo);
  const unknown = names.filter((name) => !variableOf(photo, name));
  // Each column's variable found once, not again for every row.
  const columns = names.map((name) => (name ? variableOf(photo, name) : null));
  const taken = new Set(kept.map((each) => each.name.toLowerCase()));
  const made: DataSet[] = [];
  for (const row of rows) {
    const values: Record<string, string | boolean> = {};
    for (const [i, variable] of columns.entries()) {
      if (!variable || i >= row.length) continue;
      const value = valueFor(variable.kind, row[i]);
      if (value !== null) values[variable.id] = value;
    }
    made.push({
      id: crypto.randomUUID(),
      name: freeName(taken, `Data Set ${kept.length + made.length + 1}`),
      values,
    });
  }
  if (!made.length) return null;
  return {
    ...withVariables(
      photo,
      { ...photo.variables, sets: [...kept, ...made] },
      'Import data sets',
    ),
    result: { sets: made.length, unknown },
  };
}

/** The pieces of applying a value: an edit maker, or why it can't. */
function valueEdit(
  variable: DocumentVariable,
  value: string | boolean,
  picture: (value: string) => string | null,
): { make: (now: PhotoDocument) => Edit<unknown> | null } | { missing: true } {
  if (variable.kind === 'visibility') {
    return {
      make: (now) => {
        const shown = value === true;
        const step = stepOf(now, variable.layer);
        if (step) {
          if (step.enabled === shown) return null;
          return {
            label: 'Show',
            steps: now.steps.map((each) =>
              each.id === step.id ? { ...each, enabled: shown } : each,
            ),
            selection: now.selection,
            result: undefined,
          };
        }
        const group = now.groups[variable.layer];
        if (!group || group.enabled === shown) return null;
        return {
          label: 'Show',
          steps: now.steps,
          groups: { ...now.groups, [group.id]: { ...group, enabled: shown } },
          selection: now.selection,
          result: undefined,
        };
      },
    };
  }
  if (variable.kind === 'text') {
    const words = String(value);
    return {
      make: (now) => {
        const step = stepOf(now, variable.layer);
        const text = step?.values.text;
        if (typeof text !== 'string' || text === words) return null;
        return editText(now, variable.layer, 0, Array.from(text).length, words);
      },
    };
  }
  const id = picture(String(value));
  if (!id) return { missing: true };
  return {
    make: (now) => {
      const step = stepOf(now, variable.layer);
      if (!step) return null;
      const photos = Array.isArray(step.values.photos)
        ? step.values.photos
        : [];
      if (photos[0] === id) return null;
      return {
        label: 'Replace picture',
        steps: now.steps.map((each) =>
          each.id === step.id
            ? { ...each, values: { ...each.values, photos: [id] } }
            : each,
        ),
        selection: now.selection,
        result: undefined,
      };
    },
  };
}

/**
 * The layers as a data set has them (Photoshop's Apply Data Set): each
 * variable's layer shown or hidden, its words, its picture, all one undo.
 * `picture` finds the open photo a picture's value names (by default the
 * value is the photo's id). The variables it couldn't apply (their layer
 * gone, a picture not found) by name; null when there is no such set or
 * nothing changes.
 */
export function applyDataSet(
  photo: PhotoDocument,
  id: string,
  picture: (value: string) => string | null = (value) => value,
): Edit<{ missing: string[] }> | null {
  const set = dataSetOf(photo, id);
  if (!set) return null;
  const missing: string[] = [];
  const makers: ((now: PhotoDocument) => Edit<unknown> | null)[] = [];
  for (const variable of listOf(photo)) {
    const raw = set.values[variable.id];
    // A column of a sheet that goes to no layer says nothing.
    if (raw === undefined || !variable.layer) continue;
    const value = valueFor(variable.kind, raw);
    // An empty picture or shown cell leaves the layer as it is.
    if (value === null && !String(raw).trim()) continue;
    if (!layerExists(photo, variable.layer)) {
      missing.push(variable.name);
      continue;
    }
    const made =
      value === null
        ? { missing: true as const }
        : valueEdit(variable, value, picture);
    if ('missing' in made) missing.push(variable.name);
    else {
      const { make } = made;
      makers.push((now) => {
        const edit = make(now);
        return edit && { ...edit, overLocks: true };
      });
    }
  }
  const edit = chained(photo, makers);
  if (!edit) return null;
  return {
    ...edit,
    overLocks: true,
    label: 'Apply data set',
    result: { missing },
  };
}
