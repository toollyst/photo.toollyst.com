import type { PresetStep } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import { usePhotoStore } from '../../../entities/photo';
import { appConfig } from '../../../shared/config/app';
import { localePath, pageLocale, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { clipboard } from '../../../shared/platform';
import { usePresetStore } from '../model/store';
import { applyPresetToAll } from './apply';
import { applyQuickRecipe } from './quick';

/*
 * A recipe travels in a link, after `#`: the browser never sends that part
 * to a server, and the site has none. The recipe is JSON, compressed.
 */

const PREFIX = '#recipe=';

type Shared = { name: string; steps: PresetStep[] };

async function squeeze(bytes: Uint8Array, mode: 'compress' | 'decompress') {
  const stream = new Blob([bytes as BlobPart]).stream();
  const through =
    mode === 'compress'
      ? new CompressionStream('deflate-raw')
      : new DecompressionStream('deflate-raw');
  return new Uint8Array(
    await new Response(stream.pipeThrough(through)).arrayBuffer(),
  );
}

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
    char.charCodeAt(0),
  );

/** A link that opens this site with the recipe, ready to go on photos. */
export async function recipeLink(recipe: Shared): Promise<string> {
  const json = JSON.stringify({ name: recipe.name, steps: recipe.steps });
  const packed = await squeeze(new TextEncoder().encode(json), 'compress');
  // Large tables (a LUT) can make long strings; chunks keep btoa happy.
  let binary = '';
  for (let i = 0; i < packed.length; i += 0x8000) {
    binary += String.fromCharCode(...packed.subarray(i, i + 0x8000));
  }
  const text = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  // The web opens its own links; the desktop app's address is no one else's.
  const origin = location.protocol.startsWith('http')
    ? location.origin
    : appConfig.webUrl;
  // In the language of the page it was copied from.
  return `${origin}${localePath(pageLocale(), '/')}${PREFIX}${text}`;
}

/** The recipe in a link's text, checked; null when it is not one. */
async function readRecipe(text: string): Promise<Shared | null> {
  try {
    const json = new TextDecoder().decode(
      await squeeze(fromBase64Url(text), 'decompress'),
    );
    const data = JSON.parse(json) as Partial<Shared>;
    if (typeof data.name !== 'string' || !Array.isArray(data.steps)) {
      return null;
    }
    const steps = data.steps.filter(
      (step): step is PresetStep =>
        typeof step?.toolId === 'string' &&
        !!getTool(step.toolId) &&
        (step.values === undefined || typeof step.values === 'object') &&
        (step.board === undefined || typeof step.board === 'string'),
    );
    if (!steps.length) return null;
    return {
      name: data.name.slice(0, 80) || translate('Shared recipe'),
      steps,
    };
  } catch {
    return null;
  }
}

/** Copies a recipe's link, and says so. */
export async function copyRecipeLink(recipe: Shared) {
  try {
    const link = await recipeLink(recipe);
    await clipboard().writeText(link);
    toast.add({
      type: 'success',
      title: translate('Link copied'),
      description: translate(
        'Whoever opens it gets “{name}” on their photos.',
        { name: shortenMiddle(recipe.name) },
      ),
    });
  } catch {
    toast.add({
      type: 'error',
      title: translate('Couldn’t copy the link'),
      description: translate('This browser blocked the clipboard. Try again.'),
    });
  }
}

/**
 * Opens a recipe from the page's link, if it has one: it joins this
 * browser's recipes and goes on the open photos, or on the first ones
 * opened. `quick` puts it on as Quick's recipe.
 */
export async function importSharedRecipe(quick: () => boolean) {
  if (!location.hash.startsWith(PREFIX)) return;
  const text = location.hash.slice(PREFIX.length);
  // Off the address, so a reload doesn't add it twice.
  history.replaceState(null, '', location.pathname + location.search);
  const recipe = await readRecipe(text);
  if (!recipe) {
    toast.add({
      type: 'error',
      title: translate('This recipe link doesn’t work'),
      description: translate('It may be cut short. Ask for the link again.'),
    });
    return;
  }
  const store = usePresetStore.getState();
  store.load();
  const saved = store.save(recipe.name, recipe.steps);
  const applicable = { id: saved.id, name: saved.name, steps: saved.steps };
  const apply = () =>
    quick() ? applyQuickRecipe(applicable) : applyPresetToAll(applicable);
  const open = usePhotoStore.getState().order.length > 0;
  if (open) {
    apply();
    // Pro's apply-to-all says so itself.
    if (!quick()) return;
  }
  toast.add({
    type: 'success',
    title: translate('“{name}” added to your recipes', {
      name: shortenMiddle(saved.name),
    }),
    description: open
      ? translate('It is on your photos now.')
      : translate('Open photos and it goes on them.'),
  });
  if (open) return;
  const stop = usePhotoStore.subscribe((state) => {
    if (!state.order.length) return;
    stop();
    apply();
  });
}
