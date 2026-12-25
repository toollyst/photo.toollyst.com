import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { heldTool } from '../../../shared/tools';
import { LUT_BROWSER } from './tool';

/**
 * A folder dropped while a LUT is picked: a browser hands out its files only
 * through a folder picked, so it says where that is. Whether it did.
 */
export function sayDroppedFolder(): boolean {
  const { activeId } = usePhotoStore.getState();
  if (!activeId || heldTool(activeId) !== LUT_BROWSER) return false;
  toast.add({
    type: 'info',
    title: translate('Add a folder with its button'),
    description: translate(
      'Press Add folder over the LUTs and pick it there: its subfolders come in as groups.',
    ),
  });
  return true;
}
