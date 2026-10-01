import { registerHost } from '@photo/editor/host';
import Image from 'next/image';
import Link from 'next/link';

// The editor's host on this app: Next's links and images (never optimized,
// AGENTS.md). Imported by the root layout and by the client providers, so it
// is registered in the server components' module graph and in the client's.
registerHost({ Link, Image });
