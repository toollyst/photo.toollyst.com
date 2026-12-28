import type { CullReason } from '@photo/doc';
import { msg } from '@photo/editor';

/** Why a photo stood out. */
export const REASON_WORDS: Record<CullReason, string> = {
  'eyes-closed': msg('Eyes closed'),
  'out-of-focus': msg('Out of focus'),
};
