import { useSyncExternalStore } from 'react';

const isDark = () => document.documentElement.classList.contains('dark');

function listen(heard: () => void) {
  const observer = new MutationObserver(heard);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Whether the theme is dark now. */
export const useDark = () => useSyncExternalStore(listen, isDark, () => false);
