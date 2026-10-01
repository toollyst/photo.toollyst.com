import { AdSlot, isAdSlotVisible } from './ad-slot';

export { AdSlot, isAdSlotVisible };

/**
 * The ad for the workspace, in both of its places, or none when this build
 * shows no ads (WorkspaceLayout's `ads`).
 */
export const workspaceAds = () =>
  isAdSlotVisible()
    ? { workspace: <AdSlot zone="workspace" />, quick: <AdSlot zone="quick" /> }
    : null;
