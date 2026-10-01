import { startWebDistribution } from '@photo/distribution-web';
import Image from 'next/image';
import Link from 'next/link';
import Script from 'next/script';

// A client module: on the server it is only a reference, never called.
import { useNavigate } from './navigate';

// The app's start: the web distribution with Next's link, image (never
// optimized, AGENTS.md), router and script loader. Imported by the root
// layout and by the client providers, so it runs in the server components'
// module graph and in the client's.
startWebDistribution({ Link, Image, Script, useNavigate });
