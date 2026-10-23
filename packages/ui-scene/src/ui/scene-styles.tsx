// The scene's keyframes, once in the document whoever draws it first (React
// hoists a <style> with an href and dedupes it). Under reduced motion,
// nothing moves: lines and words are simply there.

const CSS = `
@keyframes ui-scene-rise {
  from { opacity: 0; transform: translateY(22px); filter: blur(4px); }
}
@keyframes ui-scene-word {
  from { opacity: 0; transform: translateY(4px); filter: blur(6px); }
}
@keyframes ui-scene-leave {
  to { opacity: 0; transform: translateY(-6px); filter: blur(6px); }
}
@keyframes ui-scene-glow {
  from { opacity: 0.45; scale: 0.9; }
  to { opacity: 1; scale: 1.12; }
}
.ui-scene-rise { animation: ui-scene-rise 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.ui-scene-word {
  display: inline-block;
  animation: ui-scene-word 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--i) * 75ms);
}
.ui-scene-leave { animation: ui-scene-leave 0.45s ease-out both; }
.ui-scene-glow-working { animation: ui-scene-glow 1.4s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) {
  .ui-scene-rise, .ui-scene-word { animation: none; }
  .ui-scene-leave { display: none; }
  /* Working still shows: a steady, full glow instead of a pulse. */
  .ui-scene-glow-working { animation: none; opacity: 1; scale: 1.05; }
}
`;

export function SceneStyles() {
  return (
    <style href="photo-ui-scene" precedence="default">
      {CSS}
    </style>
  );
}
