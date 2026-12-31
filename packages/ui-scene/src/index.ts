// @photo/ui-scene: the AI's look, pictures only (docs/release-plan.md §2).
// The dotted orb, the dot water along the bottom and the words over it,
// ported from the frozen Dots prototype. It knows no editor, agent or
// Director: the desktop's agent screens drive it with a live session, the
// web with a sample's replay.

export { AiMark } from './ui/ai-mark';
export { DotOrb, type OrbState } from './ui/dot-orb';
export { DotWater } from './ui/dot-water';
export {
  type SceneStep,
  SceneWords,
} from './ui/scene-words';
