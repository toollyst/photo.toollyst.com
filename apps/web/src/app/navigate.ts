'use client';

import { useRouter } from 'next/navigation';

/** Moves between the app's pages in place, so open photos stay. */
export function useNavigate() {
  const router = useRouter();
  return (href: string) => router.push(href);
}
