import { workspaceAds } from '@photo/distribution-web';
import { WorkspaceLayout } from '@photo/editor/workspace';

// Shared by every workspace route, so open photos survive navigation between tools.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <WorkspaceLayout ads={workspaceAds()}>{children}</WorkspaceLayout>;
}
