import { prop } from '../schema';

/**
 * Whether a layer that moves the picture reads it as finely as it is now
 * done (`warp/read.ts`): one made before is drawn as it always was.
 */
export const SHARP = prop.boolean({
  label: 'Crisp',
  default: false,
  fresh: true,
  told: true,
  visible: () => false,
});
