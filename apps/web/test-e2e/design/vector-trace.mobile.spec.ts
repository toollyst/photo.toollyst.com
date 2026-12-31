import { test } from '../fixtures';
import { traceByFinger } from './vector-trace-finger';

/* Image trace on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

traceByFinger();
