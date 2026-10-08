import type { ModelItemView, ModelsDeps } from '@photo/director-providers';
import {
  downloadModel,
  modelStates,
  removeModel,
  updateModel,
  useModelDownloads,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

/** The models on this device, for agents: the same state and actions a person has. */
export const modelsDeps: ModelsDeps = {
  async modelItems(): Promise<ModelItemView[]> {
    const { downloads } = useModelDownloads.getState();
    return (await modelStates()).map(({ item, current, onDevice, update }) => {
      const download = downloads[item.id];
      return {
        item: item.id,
        name: item.name,
        does: item.does,
        features: item.features,
        model: current.model,
        license: current.license,
        bytes: current.files.reduce((sum, file) => sum + file.bytes, 0),
        onDevice: onDevice.length > 0,
        update,
        ...(download?.status === 'downloading'
          ? {
              downloading: Math.round(
                (download.received / download.total) * 100,
              ),
            }
          : {}),
      };
    });
  },
  async manageModel(context, item, action) {
    if (action === 'download') return downloadModel(item);
    await (action === 'update' ? updateModel(item) : removeModel(item));
    // Not a change to a photo, so not proposed: the person is told.
    toast.add({
      title: `${context.caller.client.name} ${action === 'update' ? 'updated' : 'removed'} a model`,
      description: `${item}: ${action === 'update' ? 'the newer model is on this device.' : 'it downloads again when next used.'}`,
    });
  },
};
