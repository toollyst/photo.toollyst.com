import { WorkspaceLayout } from '@photo/editor/workspace';

import { AdSlot, isAdSlotVisible } from '@/src/shared/ui/ad-slot';

// Shared by every workspace route, so open photos survive navigation between tools.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceLayout
      ads={
        isAdSlotVisible()
          ? {
              workspace: <AdSlot zone="workspace" />,
              quick: <AdSlot zone="quick" />,
            }
          : null
      }
    >
      {children}
    </WorkspaceLayout>
  );
}
