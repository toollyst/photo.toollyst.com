import { test } from '../fixtures';
import { measuredByFinger } from './measured-finger';

/* A graph's sheet and a dimension on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

measuredByFinger();
