/*
 * Calls back when this browser tab comes back to the front: it becomes
 * visible again or its window gets focus. Other tabs may have changed what is
 * saved in the meantime, so this is where stores catch up with them.
 */
export function onWindowResume(callback: () => void): () => void {
  let queued = false;
  // Switching tabs fires both events; run once for them.
  const resume = () => {
    if (queued || document.visibilityState !== 'visible') return;
    queued = true;
    setTimeout(() => {
      queued = false;
      callback();
    }, 0);
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  return () => {
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('focus', resume);
  };
}
