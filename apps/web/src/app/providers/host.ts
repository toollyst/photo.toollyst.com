import { registerHost } from '@photo/editor';
import Image from 'next/image';
import Link from 'next/link';

// The editor's host on this app: Next's links and images (never optimized,
// AGENTS.md). Registered once, when the client providers first load.
registerHost({ Link, Image });
