import { WorkspaceLayout } from '@/src/pages/workspace';

// Shared by every workspace route, so open photos survive navigation between tools.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <WorkspaceLayout>{children}</WorkspaceLayout>;
}
