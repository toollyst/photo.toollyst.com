// The models provider: the on-device models, by item (faces, and later cut
// out, erase …), and keeping them: download, update to the item's new model,
// remove. The editor uses a model when a feature needs it (downloading it
// the first time), so an agent rarely needs these; they are for "free up
// space" and "update the models". Removing or updating changes the person's
// device, so it needs permission to change things directly.

import {
  type JsonObject,
  jsonResult,
  type Provider,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import { z } from 'zod';

/** An item and its models on this device, as the window tells it. */
export type ModelItemView = {
  item: string;
  name: string;
  does: string;
  /** Photoshop and Illustrator features it powers. */
  features: readonly string[];
  /** The model it uses now, its license and size. */
  model: string;
  license: string;
  bytes: number;
  onDevice: boolean;
  /** An earlier model is on the device and this one is not. */
  update: boolean;
  /** 0–100 while downloading. */
  downloading?: number;
};

export type ModelsDeps = {
  modelItems(context: ToolContext): Promise<ModelItemView[]>;
  manageModel(
    context: ToolContext,
    item: string,
    action: 'download' | 'update' | 'remove',
  ): Promise<void>;
};

const megabytes = (bytes: number) => `${Math.round(bytes / 100_000) / 10} MB`;

const line = (view: ModelItemView): JsonObject => ({
  item: view.item,
  does: view.does,
  features: [...view.features],
  model: `${view.model} (${view.license}, ${megabytes(view.bytes)})`,
  state:
    view.downloading !== undefined
      ? `downloading ${view.downloading}%`
      : view.update
        ? 'update available'
        : view.onDevice
          ? 'on this device'
          : 'downloads when first used',
});

export const createModelsProvider = (deps: ModelsDeps): Provider => ({
  name: 'models',
  tools: [
    tool({
      name: 'models',
      title: 'On-device models',
      description:
        'The models this device runs for features like Face-Aware Liquify, by item: what each does, its model, license and size, and whether it is on the device, downloading or has an update. Features download their model the first time on their own.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) =>
        jsonResult({
          items: (await deps.modelItems(context)).map(line),
        }),
    }),
    tool({
      name: 'manage_model',
      title: 'Download, update or remove a model',
      description:
        'Keeps an item’s model on this device: "download" it now, "update" to the item’s newer model (then the older one is removed), or "remove" it to free space (it downloads again when next used). Returns the item’s state.',
      scope: 'write',
      readOnly: false,
      input: z
        .object({
          item: z.string().min(1).describe('An item, from models.'),
          action: z
            .enum(['download', 'update', 'remove'])
            .describe('What to do with it.'),
        })
        .describe('The item, and what to do.'),
      run: async ({ item, action }, context) => {
        const known = (await deps.modelItems(context)).some(
          (each) => each.item === item,
        );
        if (!known) {
          throw new Error(`There is no model item ${item}. models lists them.`);
        }
        await deps.manageModel(context, item, action);
        const after = (await deps.modelItems(context)).find(
          (each) => each.item === item,
        );
        return jsonResult(after ? line(after) : {});
      },
    }),
  ],
});
