import type { Provider } from '@photo/director-mcp';

import { addTools } from './add';
import { areaTools } from './areas';
import { changeTools } from './change';
import type { DocumentDeps } from './deps';
import { distortTools } from './distort';
import { faceTools } from './face';
import { layerTools } from './layer';
import { photoTools } from './photos';
import { placeTools } from './place';
import { readTools } from './read';
import { recentTools } from './recent';
import { recipeTools } from './recipes';
import { retouchTools } from './retouch';
import { vectorTools } from './vectors';

/**
 * The document provider: the open photos, what is done to each, the tool
 * catalogue and the recipes as tools to read, every edit as a tool that
 * hands an edit to the window, and making recipes. Each group of tools
 * takes only the part of the window it uses.
 */
export const createDocumentProvider = (deps: DocumentDeps): Provider => ({
  name: 'document',
  tools: [
    ...readTools(deps),
    ...addTools(deps),
    ...changeTools(deps),
    ...layerTools(deps),
    ...placeTools(deps),
    ...vectorTools(deps),
    ...distortTools(deps),
    ...retouchTools(deps),
    ...faceTools(deps),
    ...areaTools(deps),
    ...recipeTools(deps),
    ...photoTools(deps),
    ...recentTools(deps),
  ],
});
