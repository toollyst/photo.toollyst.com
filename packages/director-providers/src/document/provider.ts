import type { Provider } from '@photo/director';

import { areaTools } from './areas';
import type { DocumentDeps } from './deps';
import { photoTools } from './photos';
import { readTools } from './read';
import { recipeTools } from './recipes';
import { retouchTools } from './retouch';
import { vectorTools } from './vectors';
import { writeTools } from './write';

/**
 * The document provider: the open photos, what is done to each, the tool
 * catalogue and the recipes as tools to read, every edit as a tool that
 * hands an edit to the window, and making recipes.
 */
export const createDocumentProvider = (deps: DocumentDeps): Provider => ({
  name: 'document',
  tools: [
    ...readTools(deps),
    ...writeTools(deps),
    ...retouchTools(deps),
    ...areaTools(deps),
    ...vectorTools(deps),
    ...recipeTools(deps),
    ...photoTools(deps),
  ],
});
