import type {
  DataSet,
  DocumentVariable,
  PhotoDocument,
  VariableKind,
} from '../document';
import type { Edit } from '../edit';
import { layerName } from '../layers/layer-name';
import { type LayerNode, layerTree } from '../layers/layer-tree';
import { freeName, layerExists, valueFor, withVariables } from './variables';

/*
 * A design filled from a spreadsheet: its first row names the columns,
 * each row after it is one picture. The sheet comes first and its columns
 * go to layers after, by their names where those are the same (Photoshop
 * asks for the variables first, named as the file has them). All of it is
 * the document's variables and data sets: a column is a variable, one that
 * goes to no layer has none (`layer` empty), a row a data set. Each change
 * one undo.
 */

/** A layer a column can go to, and what of it one can say: which step or layer that is on. */
export type SheetLayer = {
  id: string;
  name: string;
  /** What it is itself first (its words, its picture), then whether it shows. */
  kinds: { kind: VariableKind; layer: string }[];
};

const KIND_OF: Partial<Record<string, VariableKind>> = {
  'layer:text': 'text',
  'layer:image': 'picture',
};

/** The layers a sheet's columns can go to, the top one first, as the list has them. */
export function sheetLayers(photo: PhotoDocument): SheetLayer[] {
  const found: SheetLayer[] = [];
  const walk = (nodes: LayerNode[]) => {
    for (const node of nodes.toReversed()) {
      const thing = node.thing ?? node.step;
      if (!node.gathers) {
        const kind = thing && KIND_OF[thing.toolId];
        found.push({
          id: node.id,
          name: node.group?.name || (thing ? layerName(photo, thing) : 'Layer'),
          kinds: [
            ...(kind && thing ? [{ kind, layer: thing.id }] : []),
            { kind: 'visibility', layer: node.id },
          ],
        });
      }
      walk(node.inside);
    }
  };
  walk(layerTree(photo));
  return found;
}

/** Names as they are compared: "Sub_title" is "sub title". */
const plain = (name: string) =>
  name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

/** Whether every value there is of a column says shown or not. */
const saysShown = (values: readonly string[]) => {
  const said = values.filter((value) => value.trim());
  return (
    said.length > 0 &&
    said.every((value) => valueFor('visibility', value) !== null)
  );
};

/** What the columns go to by their names, each layer's value to one of them. */
function matched(
  photo: PhotoDocument,
  names: readonly string[],
  columns: readonly string[][],
): (SheetLayer['kinds'][number] | null)[] {
  const layers = sheetLayers(photo);
  const taken = new Set<string>();
  return names.map((name, i) => {
    const wanted = plain(name);
    if (!wanted) return null;
    for (const { name: called, kinds } of layers) {
      if (plain(called) !== wanted) continue;
      const wants = saysShown(columns[i]) ? kinds.toReversed() : kinds;
      const free = wants.find(
        ({ kind, layer }) => !taken.has(`${kind} ${layer}`),
      );
      if (!free) continue;
      taken.add(`${free.kind} ${free.layer}`);
      return free;
    }
    return null;
  });
}

/** The column files are best named by: the first that says something else in every row. */
const namingColumn = (columns: readonly string[][]) =>
  columns.findIndex(
    (values) =>
      values.every((value) => value.trim()) &&
      new Set(values.map((value) => value.trim().toLowerCase())).size ===
        values.length,
  );

/** What each row is called: by its column's words, else its number. */
function called(
  sets: readonly DataSet[],
  named: string | undefined,
): DataSet[] {
  const taken = new Set<string>();
  return sets.map((set, i) => {
    const words = named && String(set.values[named] ?? '').trim();
    const name = freeName(
      taken,
      words ? words.replace(/\s+/g, ' ') : `Data Set ${i + 1}`,
    );
    return name === set.name ? set : { ...set, name };
  });
}

/**
 * A sheet (`table`, its first row the columns' names) as the photo's
 * variables and data sets, in place of those there were. A column goes
 * where the one of its name went before, else to the layer of its name.
 * How many rows and columns came, and how many go to a layer; null for a
 * sheet with no row under its names.
 */
export function putDataSheet(
  photo: PhotoDocument,
  table: readonly (readonly string[])[],
): Edit<{ rows: number; columns: number; linked: number }> | null {
  const rows = table.slice(1).filter((row) => row.some((cell) => cell.trim()));
  const width = Math.max(0, ...rows.map((row) => row.length));
  // Columns with no name and nothing in them are only the sheet's empty side.
  const at = Array.from({ length: width }, (_, i) => i).filter(
    (i) => table[0]?.[i]?.trim() || rows.some((row) => row[i]?.trim()),
  );
  if (!rows.length || !at.length) return null;
  const columns = at.map((i) => rows.map((row) => row[i] ?? ''));
  const taken = new Set<string>();
  const names = at.map((i) =>
    freeName(taken, table[0]?.[i]?.trim() || `Column ${i + 1}`),
  );
  const before = photo.variables;
  const kept = names.map((name) =>
    before?.list?.find((each) => plain(each.name) === plain(name)),
  );
  const guesses = matched(photo, names, columns);
  const goes = new Set(
    kept.flatMap((each) => (each?.layer ? [`${each.kind} ${each.layer}`] : [])),
  );
  const list = names.map((name, i): DocumentVariable => {
    const was = kept[i];
    if (was) return { ...was, name };
    const guess = guesses[i];
    const isFree = guess && !goes.has(`${guess.kind} ${guess.layer}`);
    return {
      id: crypto.randomUUID(),
      name,
      kind: isFree ? guess.kind : 'text',
      layer: isFree ? guess.layer : '',
    };
  });
  const sets = rows.map(
    (_, row): DataSet => ({
      id: crypto.randomUUID(),
      name: '',
      values: Object.fromEntries(
        list.map(({ id }, i) => [id, columns[i][row]] as const),
      ),
    }),
  );
  const naming = namingColumn(columns);
  const named =
    list.find(({ id }) => id === before?.named)?.id ?? list[naming]?.id;
  return {
    ...withVariables(
      photo,
      { list, sets: called(sets, named), ...(named ? { named } : {}) },
      'Fill from a sheet',
    ),
    result: {
      rows: rows.length,
      columns: list.length,
      linked: list.filter(({ layer }) => layer).length,
    },
  };
}

/** A column sent to a layer's value, or to none (null). What had that value before goes to none. */
export function linkColumn(
  photo: PhotoDocument,
  variableId: string,
  to: { kind: VariableKind; layer: string } | null,
): Edit | null {
  const list = photo.variables?.list ?? [];
  const now = list.find((each) => each.id === variableId);
  const layer = to?.layer ?? '';
  if (!now || (now.layer === layer && (!to || now.kind === to.kind))) {
    return null;
  }
  return {
    ...withVariables(
      photo,
      {
        ...photo.variables,
        list: list.map((each) => {
          if (each.id === variableId) {
            return { ...each, layer, kind: to?.kind ?? each.kind };
          }
          return to && each.layer === layer && each.kind === to.kind
            ? { ...each, layer: '' }
            : each;
        }),
      },
      'Link a column',
    ),
    result: undefined,
  };
}

/** The rows (and so their files) called by a column's words, or by number (null). */
export function nameRowsBy(
  photo: PhotoDocument,
  variableId: string | null,
): Edit | null {
  const { named: before, ...variables } = photo.variables ?? {};
  if ((before ?? null) === variableId || !variables.sets) return null;
  return {
    ...withVariables(
      photo,
      {
        ...variables,
        sets: called(variables.sets, variableId ?? undefined),
        ...(variableId ? { named: variableId } : {}),
      },
      'Name the rows',
    ),
    result: undefined,
  };
}

/** One cell written anew. */
export function setSheetCell(
  photo: PhotoDocument,
  setId: string,
  variableId: string,
  words: string,
): Edit | null {
  const { variables } = photo;
  const row = variables?.sets?.find((each) => each.id === setId);
  if (!row || String(row.values[variableId] ?? '') === words) return null;
  const sets = (variables?.sets ?? []).map((each) =>
    each === row
      ? { ...each, values: { ...each.values, [variableId]: words } }
      : each,
  );
  return {
    ...withVariables(
      photo,
      {
        ...variables,
        sets: variables?.named === variableId ? called(sets, variableId) : sets,
      },
      'Change a cell',
    ),
    result: undefined,
  };
}

/** The sheet taken off the photo; the layers stay as they are. */
export const removeSheet = (photo: PhotoDocument): Edit | null =>
  photo.variables?.list?.length || photo.variables?.sets?.length
    ? { ...withVariables(photo, {}, 'Remove the sheet'), result: undefined }
    : null;

/** Why a cell does nothing to its layer. */
export type CellProblem =
  /** No picture goes by that name. */
  | 'no-picture'
  /** Neither yes nor no. */
  | 'unread'
  /** The layer it goes to is gone. */
  | 'no-layer';

/** The cells of a row that would do nothing, by column; empty ones say nothing. */
export function rowProblems(
  photo: PhotoDocument,
  row: DataSet,
  hasPicture: (value: string) => boolean,
): Map<string, CellProblem> {
  const problems = new Map<string, CellProblem>();
  for (const { id, kind, layer } of photo.variables?.list ?? []) {
    const raw = row.values[id];
    if (!layer || raw === undefined || raw === '') continue;
    const value = valueFor(kind, raw);
    const problem = !layerExists(photo, layer)
      ? 'no-layer'
      : value === null
        ? 'unread'
        : kind === 'picture' && !hasPicture(String(value))
          ? 'no-picture'
          : null;
    if (problem) problems.set(id, problem);
  }
  return problems;
}
