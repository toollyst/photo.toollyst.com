import { startDesktopDistribution } from '@photo/distribution-desktop';
import Image from 'next/image';
import Link from 'next/link';

// The app's start: the desktop distribution with Next's link and image
// (never optimized). Imported by the root layout and by the client
// providers, so it runs in the server components' module graph and in the
// client's.
startDesktopDistribution({ Link, Image });
