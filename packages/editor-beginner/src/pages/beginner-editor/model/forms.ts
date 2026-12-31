import {
  fringeScreen,
  modifyScreen,
  savedScreen,
} from '../../../features/area-tools';
import {
  EDITOR_FILL_WAYS,
  fillForm,
  strokeForm,
} from '../../../features/area-work';
import { canvasSizeForm, trimMarksForm } from '../../../features/artboard-tool';
import { profileScreen } from '../../../features/assign-profile';
import { meshForm } from '../../../features/gradient-tool';
import { gridSplitForm } from '../../../features/grid-split';
import {
  documentScreen,
  gridScreen,
  guidesScreen,
} from '../../../features/guides';
import { compsScreen } from '../../../features/layer-comps';
import { globalLightForm } from '../../../features/layer-effects';
import { frameForm, skewForm } from '../../../features/layer-forms';
import { recordScreen } from '../../../features/measure';
import {
  offsetForm,
  simplifyForm,
  strokePathForm,
} from '../../../features/path-forms';
import { arrangeScreen, eachScreen } from '../../../features/place-part';
import { recolorScreen } from '../../../features/recolor-screen';
import { skyScreen } from '../../../features/sky';
import { swatchesScreen } from '../../../features/swatches-screen';
import { traceForm, tracePictureForm } from '../../../features/vector-trace';
import {
  featureForms,
  registerFeatureForms,
} from '../../../shared/lib/feature-forms';
import { fillWays, registerFillWays } from '../../../shared/lib/fill-ways';

/** The features that ask for something, or have a value of their own. */
export const EDITOR_FORMS = [
  fringeScreen,
  modifyScreen,
  profileScreen,
  fillForm,
  strokeForm,
  gridSplitForm,
  offsetForm,
  simplifyForm,
  strokePathForm,
  meshForm,
  traceForm,
  tracePictureForm,
  swatchesScreen,
  recolorScreen,
  skewForm,
  frameForm,
  globalLightForm,
  compsScreen,
  savedScreen,
  arrangeScreen,
  eachScreen,
  canvasSizeForm,
  trimMarksForm,
  guidesScreen,
  gridScreen,
  documentScreen,
  recordScreen,
  skyScreen,
];

// These, unless the distribution registered its own first.
if (!featureForms().length) registerFeatureForms(EDITOR_FORMS);
if (!fillWays().length) registerFillWays(EDITOR_FILL_WAYS);
