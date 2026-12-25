import { fringeScreen } from '../../../features/area-tools';
import {
  featureForms,
  registerFeatureForms,
} from '../../../shared/lib/feature-forms';

/** The features that ask for something, or have a value of their own. */
export const EDITOR_FORMS = [fringeScreen];

// These, unless the distribution registered its own first.
if (!featureForms().length) registerFeatureForms(EDITOR_FORMS);
