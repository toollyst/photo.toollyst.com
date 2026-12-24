import { msg, type OnceTool } from '@photo/editor';
import { TypeIcon } from 'lucide-react';

import { addTextInMiddle } from '../../../shared/lib/photo-layers';
import { showColumnForLayer } from '../../../shared/model/column';

/** New text in the middle of the photo, on a layer of its own, selected. */
export const textTool: OnceTool = {
  kind: 'once',
  id: 'text',
  name: msg('Text'),
  group: 'type',
  icon: TypeIcon,
  keys: ['t'],
  run: (photoId) => {
    if (addTextInMiddle(photoId)) showColumnForLayer();
  },
};
