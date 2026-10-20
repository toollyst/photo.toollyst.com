// Variables and data sets as a tool (Photoshop's Image › Variables): one
// design, a version a row of a spreadsheet. get_photo lists them, export's
// "sets" saves the file of each. Edits go to the window as every other
// edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  addDataSet,
  applyDataSet,
  changeDataSet,
  defineVariable,
  type Edit,
  importDataSets,
  removeDataSet,
  removeVariable,
  renameVariable,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId } from './target';

const ACTIONS = [
  'define',
  'rename',
  'remove',
  'add_set',
  'change_set',
  'remove_set',
  'import',
  'apply',
] as const;

export function variableTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'variables',
      title: 'Variables and data sets',
      description:
        'Photoshop’s variables: "define" one on `layer` (kind visibility: any layer; text: a text layer; picture: an image layer, its value an open photo’s id or name); "rename"/"remove" `id` (id or name). Data sets give each a value: "add_set" (as the layers are, changed by `values`), "change_set"/"remove_set" `id`, "import" `text` (a sheet: first row names the variables, a set a row; `replace` false adds), "apply" `id` (one undo). export "sets" saves a file a set. Returns `id`, `sets`, `missing`.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(ACTIONS),
        id: z.string().nullable().describe('A variable’s or set’s id or name.'),
        layer: z.string().nullable().describe('define: step or layer id.'),
        kind: z.enum(['visibility', 'text', 'picture']).nullable(),
        name: z.string().max(80).nullable(),
        values: z
          .record(z.string(), z.union([z.string(), z.boolean()]))
          .nullable()
          .describe('By variable name or id.'),
        text: z.string().max(200_000).nullable().describe('import: the sheet.'),
        replace: z.boolean().nullable(),
      }),
      run: async (input, context) => {
        const { action } = input;
        const id = () => {
          if (!input.id) throw new Error(`${action} takes \`id\`.`);
          return input.id;
        };
        // A picture's value: an open photo's id, or its name.
        const { photos } = deps.photos(context);
        const picture = (value: string) => {
          const wanted = value.trim().toLowerCase();
          return (
            photos.find((each) => each.id === value)?.id ??
            photos.find((each) => {
              const name = each.name.toLowerCase();
              return name === wanted || name.replace(/\.[^.]+$/, '') === wanted;
            })?.id ??
            null
          );
        };
        const given = {
          ...(input.name ? { name: input.name } : {}),
          ...(input.values ? { values: input.values } : {}),
        };
        return edit(
          context,
          input.photoId,
          (now): Edit<unknown> | null => {
            switch (action) {
              case 'define':
                if (!input.layer || !input.kind) {
                  throw new Error('define takes `layer` and `kind`.');
                }
                return defineVariable(now, {
                  layer: input.layer,
                  kind: input.kind,
                  ...(input.name ? { name: input.name } : {}),
                });
              case 'rename':
                return renameVariable(now, id(), input.name ?? '');
              case 'remove':
                return removeVariable(now, id());
              case 'add_set':
                return addDataSet(now, given);
              case 'change_set':
                return changeDataSet(now, id(), given);
              case 'remove_set':
                return removeDataSet(now, id());
              case 'import':
                if (!input.text) throw new Error('import takes `text`.');
                return importDataSets(now, input.text, {
                  replace: input.replace ?? true,
                });
              case 'apply':
                return applyDataSet(now, id(), picture);
            }
          },
          (_after, made): JsonObject => {
            const result = made.result;
            if (typeof result === 'string') return { id: result };
            return result && typeof result === 'object'
              ? (result as JsonObject)
              : {};
          },
          {
            unchanged:
              'Nothing changed: no such variable or set, a layer that can’t carry that kind (or has it), or the layers are so already.',
          },
        );
      },
    }),
  ];
}
