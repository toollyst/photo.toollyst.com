import { NotFoundPage, notFoundMetadata } from '@photo/site/not-found';
import type { Metadata } from 'next';

export const metadata: Metadata = notFoundMetadata;

export default function NotFound() {
  return <NotFoundPage />;
}
