import { test } from '../fixtures';
import { bucketByFinger } from './paint-bucket-finger';

/* A drawing painted on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

bucketByFinger();
