import { type DevelopPresetEntry, developPresetOf } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { assetBlob } from '../../../entities/photo';
import {
  developPreset,
  developPresets,
  keepDevelopPreset,
  removeDevelopPreset,
  renameDevelopPreset,
} from '../../../features/works';
import { translate } from '../../../shared/i18n';
import type { Edits } from './edits';
import type { PasteHow } from './made';

/** The presets kept on this device, as the dialog lists them; null: not read yet. */
export const usePresets = create<{
  presets: readonly DevelopPresetEntry[] | null;
}>()(() => ({ presets: null }));

export async function loadPresets() {
  usePresets.setState({ presets: await developPresets().catch(() => []) });
}

const why = (error: unknown) =>
  error instanceof Error
    ? translate(error.message)
    : translate('Couldn’t save the preset');

const isTaken = (name: string) =>
  !!usePresets
    .getState()
    .presets?.some((each) => each.name.toLowerCase() === name.toLowerCase());

/** Keeps the parts chosen of edits as a preset; why it can't be, or null. */
export async function savePreset(
  name: string,
  edits: Edits,
  { parts }: Pick<PasteHow, 'parts'>,
): Promise<string | null> {
  if (isTaken(name)) {
    return translate('There is a preset by that name already.');
  }
  const preset = developPresetOf(edits.document, { name, parts: [...parts] });
  if (!preset) return translate('A preset keeps none of these parts.');
  try {
    await keepDevelopPreset(preset, async (asset) => {
      const kept = await edits.keep(asset);
      return kept instanceof Blob ? kept : assetBlob(asset);
    });
  } catch (error) {
    return why(error);
  }
  await loadPresets();
  return null;
}

/** Calls a preset otherwise; why it can't be, or null. */
export async function renamePreset(
  name: string,
  next: string,
): Promise<string | null> {
  if (name !== next && name.toLowerCase() !== next.toLowerCase()) {
    if (isTaken(next)) {
      return translate('There is a preset by that name already.');
    }
  }
  try {
    await renameDevelopPreset(name, next);
  } catch (error) {
    return why(error);
  }
  await loadPresets();
  return null;
}

/** Takes a preset away; what brings it back, or null when it can't be taken. */
export async function removePreset(
  name: string,
): Promise<(() => Promise<void>) | null> {
  try {
    const was = await developPreset(name);
    await removeDevelopPreset(name);
    await loadPresets();
    return async () => {
      if (!was) return;
      await keepDevelopPreset(
        was.preset,
        async (asset) => was.assets[asset] ?? null,
      );
      await loadPresets();
    };
  } catch (error) {
    toast.add({ type: 'error', title: why(error) });
    return null;
  }
}
