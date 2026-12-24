import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';

/**
 * Tells the person that a photo's light and color stayed as they are: a
 * layer they are on is hidden or locked. Always true: it was told.
 */
export function tellHeld(): true {
  toast.add({
    type: 'info',
    title: translate('The photo’s light and color is hidden or locked'),
    description: translate('Turn it back on first. Nothing changed.'),
  });
  return true;
}
