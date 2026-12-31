import { test } from '../fixtures';
import { layoutByFinger } from './text-layout-finger';

/* Where a text's letters go, on a phone. */

test.use({ viewport: { width: 390, height: 844 } });
layoutByFinger();
