import type { Provider } from '@photo/director-mcp';

import { actionTools } from './actions';
import { addTools } from './add';
import { animationTools } from './animation';
import { areaTools } from './areas';
import { artboardTools } from './artboards';
import { blemishTools } from './blemishes';
import { blurTools } from './blur';
import { bodyTools } from './body';
import { changeTools } from './change';
import { colorTools } from './color';
import { compTools } from './comps';
import { cullingTools } from './culling';
import type { DocumentDeps } from './deps';
import { distortTools } from './distort';
import { faceTools } from './face';
import { findTextTools } from './find-text';
import { fontTools } from './fonts';
import { settlingFrames } from './frames';
import { geotagTools } from './geotag';
import { guideTools } from './guides';
import { historyTools } from './history';
import { layerTools } from './layer';
import { libraryTools } from './library';
import { lutTools } from './luts';
import { measureTools } from './measure';
import { mergeTools } from './merge';
import { openEyesTools } from './open-eyes';
import { peopleTools } from './people';
import { photoTextTools } from './photo-text';
import { photoTools } from './photos';
import { placeTools } from './place';
import { placesFor } from './places';
import { readTools } from './read';
import { recentTools } from './recent';
import { redEyeTools } from './red-eye';
import { retouchTools } from './retouch';
import { sharedLibraryTools } from './shared-library';
import { skyTools } from './sky';
import { sliceTools } from './slices';
import { stackTools } from './stacks';
import { swatchTools } from './swatches';
import { textTools } from './text';
import { timelineTools } from './timeline';
import { variableTools } from './variables';
import { vectorTools } from './vectors';
import { whiteBalanceTools } from './white-balance';

/**
 * The document provider: the open photos and their layers to read, and
 * every edit as a tool that hands an edit to the window. Each group of
 * tools takes only the part of the window it uses. The library and Recent
 * are read as the caller may see them: without where photos were taken
 * when the person keeps that from it. A tool on a photo reads it once its
 * canvas is known at full size (`settlingFrames`).
 */
export const createDocumentProvider = (given: DocumentDeps): Provider => {
  const deps = placesFor(given);
  return {
    name: 'document',
    tools: settlingFrames(
      [
        ...readTools(deps),
        ...addTools(deps),
        ...changeTools(deps),
        ...historyTools(deps),
        ...whiteBalanceTools(deps),
        ...blurTools(deps),
        ...layerTools(deps),
        ...placeTools(deps),
        ...vectorTools(deps),
        ...distortTools(deps),
        ...retouchTools(deps),
        ...faceTools(deps),
        ...redEyeTools(deps),
        ...blemishTools(deps),
        ...openEyesTools(deps),
        ...photoTextTools(deps),
        ...bodyTools(deps),
        ...skyTools(deps),
        ...areaTools(deps),
        ...photoTools(deps),
        ...mergeTools(deps),
        ...artboardTools(deps),
        ...guideTools(deps),
        ...colorTools(deps),
        ...compTools(deps),
        ...variableTools(deps),
        ...measureTools(deps),
        ...sliceTools(deps),
        ...animationTools(deps),
        ...timelineTools(deps),
        ...textTools(deps),
        ...swatchTools(deps),
        ...sharedLibraryTools(deps),
        ...lutTools(deps),
        ...fontTools(deps),
        ...findTextTools(deps),
        ...cullingTools(deps),
        ...actionTools(deps),
        ...recentTools(deps),
        ...libraryTools(deps),
        ...stackTools(deps),
        ...peopleTools(deps),
        ...geotagTools(deps),
      ],
      deps,
    ),
  };
};
