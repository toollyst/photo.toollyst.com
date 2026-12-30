import { openSheet } from '../../../features/data-sheet';
import { startPattern } from '../../../features/patterns';
import { registerFeaturePresses } from '../../../shared/lib/feature-press';

// The features that open a screen of their own where they are pressed.
registerFeaturePresses({
  'data-sets': openSheet,
  'make-pattern': startPattern,
});
