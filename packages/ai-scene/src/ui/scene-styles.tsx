// The scene's keyframes, once in the document whoever draws it first (React
// hoists a <style> with an href and dedupes it). Under reduced motion,
// nothing moves: lines and words are simply there.

const CSS = `
@keyframes ai-scene-rise {
  from { opacity: 0; transform: translateY(22px); filter: blur(4px); }
}
@keyframes ai-scene-word {
  from { opacity: 0; transform: translateY(4px); filter: blur(6px); }
}
@keyframes ai-scene-leave {
  to { opacity: 0; transform: translateY(-6px); filter: blur(6px); }
}
@keyframes ai-scene-glow {
  from { opacity: 0.45; scale: 0.9; }
  to { opacity: 1; scale: 1.12; }
}
.ai-scene-rise { animation: ai-scene-rise 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.ai-scene-word {
  display: inline-block;
  animation: ai-scene-word 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--i) * 75ms);
}
.ai-scene-leave { animation: ai-scene-leave 0.45s ease-out both; }
.ai-scene-glow-working { animation: ai-scene-glow 1.4s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) {
  .ai-scene-rise, .ai-scene-word { animation: none; }
  .ai-scene-leave { display: none; }
  .ai-scene-glow-working { animation-duration: 3s; }
}
`;

export function SceneStyles() {
  return (
    <style href="photo-ai-scene" precedence="default">
      {CSS}
    </style>
  );
}
